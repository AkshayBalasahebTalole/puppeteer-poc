# NestJS + Puppeteer PDF Generation — POC

**Purpose:** Validate whether NestJS + Puppeteer can render dense, multi-page costsheet PDFs on the backend fast enough for production use, and establish baseline numbers before committing to the approach.

**Decision context:** The legacy Granit system generates costsheets in milliseconds using a binary report engine (Crystal Reports / SSRS). This POC measures how close a browser-based HTML→PDF pipeline can get, and identifies trade-offs.

---

## Table of Contents

1. [Architecture](#architecture)
2. [Project Structure](#project-structure)
3. [Environment](#environment)
4. [Prerequisites](#prerequisites)
5. [Setup](#setup)
6. [Running the App](#running-the-app)
7. [Swagger UI](#swagger-ui)
8. [API](#api)
9. [Configuration](#configuration)
10. [Running the Benchmark](#running-the-benchmark)
11. [Benchmark Results](#benchmark-results)
12. [PDF Quality Checks](#pdf-quality-checks)
13. [How to Change Row Count](#how-to-change-row-count)
14. [Migrating to the Real Project](#migrating-to-the-real-project)
15. [Recommendation](#recommendation)

---

## Architecture

### Service responsibilities (layered pipeline)

```
Request
   │
   ▼
PdfController          ← route handler only; no business logic
   │  calls
   ▼
TemplateService        ← produces HTML string from template + data
   │  returns html
   │
   ▼ (controller passes html to)
PdfService             ← HTML → PDF bytes; knows nothing about templates
   │  uses
   ▼
BrowserService         ← Chromium lifecycle only; no PDF or template logic
```

Each layer has one job. `TemplateService` is the only file that changes when swapping the fixture for a real template engine (Handlebars/Nunjucks). `PdfService` and `BrowserService` are reused unchanged in production.

### Core decisions

| Decision | Choice | Reason |
|---|---|---|
| Browser lifecycle | Single `BrowserService` singleton, launched at app startup via `OnModuleInit` | Avoids ~1–2s Chromium cold-start on every request |
| Page lifecycle | New `Page` per request, closed in `finally` | Isolates state between requests; pages are cheap |
| Template rendering | `TemplateService` — separate from PDF rendering | Swapping Handlebars for the fixture does not touch `PdfService` or `BrowserService` |
| PDF save | `fs.writeFile` to `output/` directory | Verifies file size and allows manual inspection |
| Measurement | `performance.now()` inside `PdfService` (render + full time) + `fetch` timestamp in benchmark (client RTT) | Millisecond precision; isolates network overhead from render |
| Template constants | Row count and PDF options live in `pdf.constants.ts` only | One place to change for all scenarios |

### Browser reuse — why it matters

```
Without reuse (new browser per request):
  Request 1:  [launch Chromium ~1200ms] [render 3800ms] = 5000ms
  Request 2:  [launch Chromium ~1200ms] [render 3800ms] = 5000ms

With reuse (this POC):
  App start:  [launch Chromium ~800ms]  ← one-time cost
  Request 1:  [new page ~50ms] [render 3800ms] [close page] = 3850ms
  Request 2:  [new page ~50ms] [render 3800ms] [close page] = 3850ms
```

---

## Project Structure

```
Puppeteer_POC/
├── src/
│   ├── pdf/                          ← self-contained module; copy to real project as-is
│   │   ├── pdf.module.ts             ← registers all providers + exports PdfService + TemplateService
│   │   ├── pdf.controller.ts         ← POST /poc/pdf; calls TemplateService then PdfService
│   │   ├── template.service.ts       ← produces HTML; swap this for Handlebars in real project
│   │   ├── pdf.service.ts            ← HTML → PDF bytes; page lifecycle + timing; no template logic
│   │   ├── browser.service.ts        ← singleton Chromium; OnModuleInit / OnModuleDestroy
│   │   ├── interfaces/
│   │   │   └── pdf-options.interface.ts   ← PdfGenerateOptions, PdfGenerateResult types
│   │   ├── dto/
│   │   │   ├── pdf-request.dto.ts    ← validates POST body; @ApiProperty for Swagger
│   │   │   └── pdf-response.dto.ts   ← typed response shape; @ApiProperty for Swagger
│   │   ├── templates/
│   │   │   └── costsheet.html        ← 14-col landscape table, {{COSTSHEET_ROWS}} placeholder
│   │   └── constants/
│   │       └── pdf.constants.ts      ← all tunable values in one place
│   ├── app.module.ts
│   └── main.ts                       ← enableShutdownHooks() for clean Chromium exit
│
├── benchmark/
│   └── run.ts                        ← 10-shot benchmark, prints summary table
│
├── test/
│   ├── pdf.e2e-spec.ts               ← 3 e2e tests: default costsheet, custom HTML, bad input
│   └── jest-e2e.json
│
├── output/                           ← generated PDFs land here (gitignored)
│   └── .gitkeep
│
├── .env                              ← PORT, PDF_OUTPUT_DIR (not committed)
├── .env.example                      ← template for .env
├── tsconfig.json                     ← base TS config (IDE + benchmark + test)
├── tsconfig.build.json               ← extends base; rootDir=src, excludes test+benchmark
├── nest-cli.json                     ← assets: copies costsheet.html to dist/pdf/templates/
└── package.json
```

### Why `tsconfig.build.json` exists separately

`tsconfig.json` has no `rootDir` restriction so the IDE, benchmark (`ts-node`), and e2e tests all compile cleanly. `tsconfig.build.json` adds `"rootDir": "./src"` and excludes `test/` and `benchmark/` so `nest build` outputs `dist/main.js` (not `dist/src/main.js`), keeping `__dirname`-relative template paths correct in production.

---

## Environment

| Item | Value |
|---|---|
| OS | Ubuntu 20.04 LTS (Linux 5.15.0 x86_64) |
| CPU | 4 cores |
| RAM | 16 GB |
| Node.js | v24.22.2 (via nvm) |
| npm | v11.19.1 |
| Puppeteer | 23.11.1 |
| Chromium | 131.0.6778.204 (bundled, downloaded by Puppeteer) |

---

## Prerequisites

- **nvm** installed (Node version manager)
- **Node 24** available via nvm:

```bash
nvm install 24
nvm use 24
node --version   # should print v24.x.x
```

> The system default Node on this server is v14. Always activate Node 24 before running any command in this project.

---

## Setup

```bash
# 1. Activate Node 24
export NVM_DIR="$HOME/.nvm" && source "$NVM_DIR/nvm.sh" && nvm use 24

# 2. Install dependencies (Puppeteer downloads Chromium automatically)
npm install

# 3. Approve Puppeteer's install script if npm blocks it
npm install-scripts approve puppeteer
npm install

# 4. Copy .env
cp .env.example .env
# Edit PORT if 3001 is occupied
```

> Chromium is downloaded to `~/.cache/puppeteer/chrome/` on first install. Subsequent installs reuse the cache.

---

## Running the App

### Development (ts-node, watch mode)

```bash
export NVM_DIR="$HOME/.nvm" && source "$NVM_DIR/nvm.sh" && nvm use 24
npm run start:dev
```

### Production (compiled JS)

```bash
export NVM_DIR="$HOME/.nvm" && source "$NVM_DIR/nvm.sh" && nvm use 24
npm run build
node dist/main.js
```

On startup you will see:

```
[Bootstrap] Application  → http://192.168.31.142:3001
[Bootstrap] Swagger UI   → http://192.168.31.142:3001/api
[Bootstrap] OpenAPI JSON → http://192.168.31.142:3001/api-json
```

The IP is auto-detected. Use those URLs — not `localhost` — when accessing from another machine.

> **Important:** If `nest build` runs but produces no JS files, delete the stale incremental cache and rebuild:
>
> ```bash
> rm -f tsconfig.build.tsbuildinfo
> npm run build
> ```
>
> This happens when `dist/` is deleted without deleting the `.tsbuildinfo` file. TypeScript incremental mode sees no source changes and skips compilation.

---

## Swagger UI

Swagger is mounted at `/api` on startup. The app binds to `0.0.0.0` and auto-detects the server's LAN IP, so Swagger UI works from **any machine on the same network** — not just the server itself.

On startup the logs print the exact URLs to use:

```
Application  → http://192.168.31.142:3001
Swagger UI   → http://192.168.31.142:3001/api
OpenAPI JSON → http://192.168.31.142:3001/api-json
```

> Replace `192.168.31.142` with whatever IP is printed in your terminal — it is auto-detected.

**How to test from Swagger UI:**

1. Start the server: `npm run build && node dist/main.js`
2. Open the **Swagger UI** URL printed in the terminal (use the IP, not `localhost`, if accessing from another machine)
3. In the **Servers** dropdown at the top of Swagger UI, select `http://<server-ip>:3001`
4. Expand **POST /poc/pdf**
5. Click **Try it out**
6. Set the `json` query parameter to `true` — this returns metrics as JSON instead of a PDF binary (Swagger UI cannot display binary downloads inline)
7. To render the built-in 50-page costsheet: leave `htmlContent` **blank** (delete the example text)
8. To render custom HTML: paste your HTML string into `htmlContent`
9. Click **Execute**
10. Response body shows `renderTimeMs`, `fullTimeMs`, `fileSizeKb`, and memory metrics

> **Why set `?json=true`?** By default the endpoint returns a PDF binary with `Content-Disposition: attachment`. Swagger UI shows "Unrecognized response type; unable to display" for binary responses. The `?json=true` parameter switches the response to JSON metrics so results are visible directly in the Swagger response pane. For a real file download, omit the parameter (use curl or the browser address bar).

> **Why select the server from the dropdown?** Swagger UI's "Try it out" sends requests from your browser. If the browser sends to `localhost:3001` but the server is on a different machine, the request fails with "Failed to fetch". Selecting the IP server entry fixes this.

**CORS:** `app.enableCors()` is enabled — the browser can call the API cross-origin without restrictions. This is intentional for a POC; restrict origins in production.

**Schemas documented:**
- `PdfRequestDto` — optional `htmlContent` field with example
- `PdfResponseDto` — all response fields with descriptions and example values

---

## API

### `POST /poc/pdf`

Renders a PDF and saves it to `output/`. Supports two response modes via the `json` query parameter.

**Request body** (all fields optional):

```json
{
  "htmlContent": "<html>...</html>"
}
```

If `htmlContent` is omitted, the built-in costsheet fixture is used (row count controlled by `PDF_CONSTANTS.COSTSHEET_ROWS`).

---

**Mode 1 — Binary download (default, no query param)**

Returns the PDF as a binary file download (`Content-Type: application/pdf`, `Content-Disposition: attachment`). Metric headers are always included.

```bash
curl -s -X POST http://192.168.31.142:3001/poc/pdf \
  -H "Content-Type: application/json" \
  -d '{}' \
  -o costsheet.pdf \
  -D -    # print response headers to see X-Render-Time-Ms etc.
```

Response headers:
```
X-Render-Time-Ms: 4156
X-Full-Time-Ms: 4234
X-File-Size-Kb: 6911
X-Node-Heap-Delta-Mb: 1.37
X-Chromium-Heap-Mb: 2.26
```

---

**Mode 2 — JSON metrics (`?json=true`)**

Returns timing and size metrics as JSON. Use this in Swagger UI or when you do not need the PDF binary.

```bash
curl -s -X POST "http://192.168.31.142:3001/poc/pdf?json=true" \
  -H "Content-Type: application/json" \
  -d '{}'
```

```json
{
  "success": true,
  "filePath": "/absolute/path/to/output/costsheet-1234567890.pdf",
  "fileSizeKb": 6911,
  "renderTimeMs": 4156,
  "fullTimeMs": 4234,
  "nodeHeapDeltaMb": 1.37,
  "chromiumHeapMb": 2.26
}
```

---

**Metric field reference:**

| Field | Meaning |
|---|---|
| `renderTimeMs` | `page.setContent()` start → `page.pdf()` returns. Pure Chromium layout + rasterise time. |
| `fullTimeMs` | Request handler entry → `fs.writeFile` completes. Includes page open/close + disk write. |
| `nodeHeapDeltaMb` | Node.js heap used before vs after. Noisy due to GC; large PDF buffer allocation causes spikes. |
| `chromiumHeapMb` | Chromium's JS heap for the page (`page.metrics().JSHeapUsedSize`). Stable; reflects DOM size. |

---

## Configuration

All tunable values are in one file: [src/pdf/constants/pdf.constants.ts](src/pdf/constants/pdf.constants.ts)

```typescript
export const PDF_CONSTANTS = {
  PAGE_TIMEOUT_MS: 30_000,          // max wait for page.setContent()
  VIEWPORT: { width: 1280, height: 900 },
  PDF_OPTIONS: {
    format: 'A4',
    landscape: true,
    printBackground: true,
    margin: { top: '10mm', right: '8mm', bottom: '10mm', left: '8mm' },
  },
  OUTPUT_DIR: 'output',
  // Change this to test different page-count scenarios:
  //   1370 ≈ 50 pages  (target production scenario)
  //   3000 ≈ 110 pages (stress test)
  //    200 ≈ 12 pages  (quick smoke test)
  COSTSHEET_ROWS: 1370,
};
```

**`.env` variables:**

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3001` | HTTP listen port |
| `PDF_OUTPUT_DIR` | `output` | Directory where PDFs are saved |

---

## Running the Benchmark

The benchmark script sends 10 sequential `POST /poc/pdf` requests and prints a summary table.

```bash
# Terminal 1 — start the server
export NVM_DIR="$HOME/.nvm" && source "$NVM_DIR/nvm.sh" && nvm use 24
npm run build && node dist/main.js

# Terminal 2 — run benchmark
export NVM_DIR="$HOME/.nvm" && source "$NVM_DIR/nvm.sh" && nvm use 24
npm run benchmark
```

**What it measures:**

- Run 1 is flagged **cold** (browser already running, but first page open in this session)
- Runs 2–10 are **warm** (browser + internal Chromium caches populated)
- Columns: `Render`, `Full`, `Client RTT`, `SizeKB`, `NodeΔMB`, `CrHeapMB`
- Summary: cold vs warm average vs warm worst case

---

## Benchmark Results

All results captured on the environment listed above. Each test run 10 times sequentially.

---

### Test A — 12 pages (200 rows, smoke test)

| Metric | Cold (run 1) | Warm avg (2–10) | Warm worst |
|---|---|---|---|
| Render time | 1,085 ms | **712 ms** | 760 ms |
| Full time | 1,163 ms | 758 ms | 808 ms |
| Client RTT | 1,513 ms | 769 ms | 818 ms |
| PDF size | 1,109 KB | 1,109 KB | — |
| Node heap delta | 13.5 MB | ~7 MB | 83 MB |
| Chromium heap | 1.18 MB | 1.18 MB | — |

---

### Test B — 50 pages (1,370 rows, **production target**)

| Metric | Cold (run 1) | Warm avg (2–10) | Warm worst |
|---|---|---|---|
| Render time | 3,783 ms | **4,597 ms** | **6,573 ms** |
| Full time | 3,859 ms | 4,667 ms | 6,658 ms |
| Client RTT | 3,969 ms | 4,684 ms | 6,679 ms |
| PDF size | 6,911 KB | 6,911 KB | — |
| Node heap delta | 1.4 MB | 20 MB | 192 MB |
| Chromium heap | 2.26 MB | 2.27 MB | — |

---

### Test C — 110 pages (3,000 rows, stress test)

| Metric | Cold (run 1) | Warm avg (2–10) | Warm worst |
|---|---|---|---|
| Render time | 9,199 ms | **16,465 ms** | **31,130 ms** |
| Full time | 9,348 ms | 16,597 ms | 31,445 ms |
| PDF size | 15,091 KB | 15,091 KB | — |
| Node heap delta | 384 MB | — | — |
| Chromium heap | 5.45 MB | 4.33 MB | — |

---

### Scaling summary

| Pages | Rows | Warm avg render | Warm worst render | PDF size |
|---|---|---|---|---|
| 12 | 200 | 712 ms | 760 ms | 1.1 MB |
| 50 | 1,370 | 4,597 ms | 6,573 ms | 6.8 MB |
| 110 | 3,000 | 16,465 ms | 31,130 ms | 14.7 MB |

Scaling is **super-linear** — tripling pages from 12→50 multiplies render time by ~6×. This is because Chromium's layout engine cost grows with total DOM nodes, not just page count.

---

### Why warm is slower than cold (Test B, runs 8–10)

Runs 8–10 show 5.5–6.5s vs runs 2–4 at 3.6–4.0s. Root cause: GC pressure. Each request allocates ~7MB PDF buffer. After several requests, V8 triggers a major GC cycle which pauses the event loop. The `nodeHeapDeltaMb` column shows this — values swing from +192MB to -196MB, indicating large allocation-collect cycles. Chromium heap stays flat (2.26–2.28 MB), confirming the pressure is on the Node.js side.

---

## PDF Quality Checks

### `thead` repeating on every page

**Result: Yes, works correctly.**

CSS rule used:
```css
thead {
  display: table-header-group;
}
```

`display: table-header-group` is the CSS property that tells the print engine to repeat the `<thead>` block at the top of each printed page. Puppeteer's Chromium respects this. Verified visually on the generated PDFs.

### Row splitting across pages

**Result: No bad splits. `break-inside: avoid` works.**

CSS rule used:
```css
tbody tr {
  break-inside: avoid;
  page-break-inside: avoid; /* legacy alias for older Chromium */
}
```

Each row stays intact. Rows that would straddle a page boundary are pushed to the next page. The gap at the bottom of such pages is intentional. Verified on 50-page and 110-page outputs.

### Memory spike on large pages

**Result: Chromium heap stable; Node.js heap shows GC pressure on large PDFs.**

- Chromium JS heap per page: **1.18 MB (12-page)** → **5.45 MB (110-page)**. Linear and expected.
- Node.js heap delta: **highly variable** due to `page.pdf()` returning a large `Buffer`. A 15MB PDF buffer triggers GC cycles that show as apparent memory spikes. No actual leak — values return to baseline after GC.
- No slowdown or crash observed within 10 runs.

### Rows per page (actual vs intended)

Target was 60 rows/page. Actual: **~27 rows/page**.

The description column contains text that wraps to 2 lines on a 19%-width column in landscape A4 at 6pt. With `break-inside: avoid`, the full 2-line row occupies doubled height, reducing rows/page. This matches real costsheet behaviour where long item descriptions wrap.

To approximate 60 rows/page in the real project, description text must be shortened or the column widened at the expense of numeric columns.

---

## How to Change Row Count

Edit [src/pdf/constants/pdf.constants.ts](src/pdf/constants/pdf.constants.ts):

```typescript
COSTSHEET_ROWS: 1370,   // change this number
```

Then rebuild:

```bash
rm -f tsconfig.build.tsbuildinfo
npm run build
node dist/main.js
```

The template uses `{{COSTSHEET_ROWS}}` as a placeholder. `TemplateService` injects the constant at startup. No other files need to change.

---

## Migrating to the Real Project

The `src/pdf/` directory is a self-contained NestJS module. Steps to move it:

### 1. Copy the module

```bash
cp -r src/pdf/ /path/to/real-project/src/pdf/
```

### 2. Register in AppModule

```typescript
// real-project/src/app.module.ts
import { PdfModule } from './pdf/pdf.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PdfModule,
    // ... other modules
  ],
})
export class AppModule {}
```

### 3. Replace only `TemplateService` — nothing else changes

This is the key architectural decision. The pipeline is:

```
Controller → TemplateService (swap this) → PdfService (keep) → BrowserService (keep)
```

**POC `TemplateService`** (what exists now):
```typescript
render(): string {
  return this.fixtureHtml;  // static file with injected constants
}
```

**Real project `TemplateService`** (Handlebars example):
```typescript
// npm install handlebars @types/handlebars
import * as Handlebars from 'handlebars';

async render(templateName: string, data: CostsheetDto): Promise<string> {
  const source = fs.readFileSync(
    path.join(__dirname, 'templates', `${templateName}.hbs`), 'utf-8'
  );
  return Handlebars.compile(source)(data);
}
```

`BrowserService`, `PdfService`, `PdfGenerateOptions`, `PdfGenerateResult`, and `PDF_CONSTANTS` require **zero changes**.

### 4. Update the controller to pass real data

```typescript
// real-project controller
@Post('costsheet')
async generateCostsheet(
  @Body() dto: GenerateCostsheetDto,
  @Res() res: Response,
): Promise<void> {
  const html = await this.templateService.render('costsheet', dto);
  const result = await this.pdfService.generate({ htmlContent: html });
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="costsheet-${dto.projectCode}.pdf"`,
  });
  res.send(result.buffer);  // see step 5 below
}
```

### 5. Stream PDF to client instead of saving to disk

In `PdfService.generate()`, expose the buffer in the result:

```typescript
// Add buffer to PdfGenerateResult interface:
export interface PdfGenerateResult {
  buffer: Buffer;          // ← add this
  filePath: string;
  fileSizeBytes: number;
  renderTimeMs: number;
  fullTimeMs: number;
  nodeHeapDeltaMb: number;
  chromiumHeapMb: number;
}

// In PdfService, return pdfBuffer alongside the rest:
return { buffer: pdfBuffer, filePath, fileSizeBytes: pdfBuffer.length, ... };
```

For the POC, `fs.writeFile` stays so you can inspect the output. Remove it in production.

### 6. Add a browser pool for concurrent users

The current singleton browser serialises all requests. For concurrent users, replace `BrowserService` with `puppeteer-cluster`:

```bash
npm install puppeteer-cluster
```

Configure pool size based on expected concurrent users and available RAM (each Chromium instance uses ~150–300 MB RSS).

---

## Recommendation

**50-page costsheet: 4–7 seconds warm render.** This is the production-realistic number.

| Approach | 50-page time | Complexity | HTML/CSS control |
|---|---|---|---|
| Puppeteer (this POC) | 4–7 s | Low | Full |
| `pdfkit` / `pdf-lib` | ~200 ms | High (manual layout) | None |
| Granit / SSRS / Crystal | <100 ms | None (existing) | None |

**Use Puppeteer if:**
- UX allows "generating, please wait…" with a spinner (3–7s is acceptable for a document download)
- HTML/CSS template control matters (branding, responsive columns, `@page` headers/footers)
- Concurrent users are low or a browser pool is provisioned

**Do not use Puppeteer if:**
- Sub-1s generation is required
- Many simultaneous users will generate PDFs (single browser serialises; pool adds memory per slot ~300MB)

**If proceeding to production:**
- Add `puppeteer-cluster` with 3 browser instances to handle burst concurrency
- Use Handlebars for the template engine — well-supported, `{{variable}}` syntax, no external process
- Remove `fs.writeFile` from `PdfService` and stream the buffer directly to the HTTP response
