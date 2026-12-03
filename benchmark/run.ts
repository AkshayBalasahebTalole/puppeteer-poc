/**
 * Benchmark: 10 sequential POST /poc/pdf requests.
 * Run with: npm run benchmark   (server must be running: npm run start:dev)
 *
 * Measures:
 *  - render time (HTML loaded → PDF bytes ready, measured inside PdfService)
 *  - full time   (request received → response sent, measured inside PdfService)
 *  - client time (fetch RTT including network + serialisation)
 *  - PDF file size
 *  - Node heap delta and Chromium JS heap per request
 */

const BASE_URL = process.env.BENCHMARK_URL ?? 'http://localhost:3001';
const RUNS = 10;

interface ApiResponse {
  success: boolean;
  filePath: string;
  fileSizeKb: number;
  renderTimeMs: number;
  fullTimeMs: number;
  nodeHeapDeltaMb: number;
  chromiumHeapMb: number;
}

interface BenchRow {
  run: number;
  type: 'cold' | 'warm';
  renderTimeMs: number;
  fullTimeMs: number;
  clientTimeMs: number;
  fileSizeKb: number;
  nodeHeapDeltaMb: number;
  chromiumHeapMb: number;
}

function pad(v: string | number, n: number, right = false): string {
  const s = String(v);
  return right ? s.padEnd(n) : s.padStart(n);
}

function avg(arr: number[]): number {
  return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
}

function max(arr: number[]): number {
  return Math.max(...arr);
}

async function runBenchmark(): Promise<void> {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  NestJS + Puppeteer PDF Benchmark');
  console.log(`  Target : ${BASE_URL}/poc/pdf`);
  console.log(`  Runs   : ${RUNS}  (run 1 = cold start, runs 2-${RUNS} = warm/browser reused)`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  console.log(
    '  Run  Type   Render    Full    Client   SizeKB   NodeΔMB  CrHeapMB',
  );
  console.log(
    '  ───  ─────  ──────   ──────  ──────   ──────   ───────  ────────',
  );

  const rows: BenchRow[] = [];

  for (let i = 1; i <= RUNS; i++) {
    const clientStart = Date.now();
    const res = await fetch(`${BASE_URL}/poc/pdf?json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(60_000),
    });

    if (!res.ok) {
      console.error(`  Run ${i} FAILED — HTTP ${res.status}`);
      process.exit(1);
    }

    const text = await res.text();
    let data: ApiResponse;
    try {
      data = JSON.parse(text) as ApiResponse;
    } catch {
      console.error(`  Run ${i} FAILED — non-JSON response:`, text);
      process.exit(1);
    }
    const clientTimeMs = Date.now() - clientStart;

    const row: BenchRow = {
      run: i,
      type: i === 1 ? 'cold' : 'warm',
      renderTimeMs: data.renderTimeMs,
      fullTimeMs: data.fullTimeMs,
      clientTimeMs,
      fileSizeKb: data.fileSizeKb,
      nodeHeapDeltaMb: data.nodeHeapDeltaMb,
      chromiumHeapMb: data.chromiumHeapMb,
    };
    rows.push(row);

    console.log(
      `  ${pad(i, 3)}  ${pad(row.type, 5, true)}  ` +
        `${pad(row.renderTimeMs + 'ms', 7)}  ` +
        `${pad(row.fullTimeMs + 'ms', 7)}  ` +
        `${pad(row.clientTimeMs + 'ms', 7)}  ` +
        `${pad(row.fileSizeKb, 6)}   ` +
        `${pad(row.nodeHeapDeltaMb, 7)}  ` +
        `${pad(row.chromiumHeapMb, 8)}`,
    );
  }

  const cold = rows[0];
  const warm = rows.slice(1);

  if (warm.length === 0) {
    console.log('\n  Not enough runs for warm stats (need RUNS > 1).\n');
    return;
  }

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  SUMMARY');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  console.log('  Metric              Cold (run 1)        Warm avg (2–10)     Warm worst');
  console.log('  ──────────────────  ──────────────────  ──────────────────  ──────────────────');

  const summaryRows: [string, string, string, string][] = [
    [
      'Render time',
      `${cold.renderTimeMs} ms`,
      `${avg(warm.map((r) => r.renderTimeMs))} ms`,
      `${max(warm.map((r) => r.renderTimeMs))} ms`,
    ],
    [
      'Full time (server)',
      `${cold.fullTimeMs} ms`,
      `${avg(warm.map((r) => r.fullTimeMs))} ms`,
      `${max(warm.map((r) => r.fullTimeMs))} ms`,
    ],
    [
      'Client RTT',
      `${cold.clientTimeMs} ms`,
      `${avg(warm.map((r) => r.clientTimeMs))} ms`,
      `${max(warm.map((r) => r.clientTimeMs))} ms`,
    ],
    [
      'PDF file size',
      `${cold.fileSizeKb} KB`,
      `${avg(warm.map((r) => r.fileSizeKb))} KB`,
      `${max(warm.map((r) => r.fileSizeKb))} KB`,
    ],
    [
      'Node heap delta',
      `${cold.nodeHeapDeltaMb} MB`,
      `${(warm.reduce((a, r) => a + r.nodeHeapDeltaMb, 0) / warm.length).toFixed(2)} MB`,
      `${max(warm.map((r) => r.nodeHeapDeltaMb))} MB`,
    ],
    [
      'Chromium heap',
      `${cold.chromiumHeapMb} MB`,
      `${(warm.reduce((a, r) => a + r.chromiumHeapMb, 0) / warm.length).toFixed(2)} MB`,
      `${max(warm.map((r) => r.chromiumHeapMb))} MB`,
    ],
  ];

  for (const [label, c, wa, ww] of summaryRows) {
    console.log(
      `  ${pad(label, 18, true)}  ${pad(c, 18, true)}  ${pad(wa, 18, true)}  ${ww}`,
    );
  }

  console.log('\n');
}

runBenchmark().catch((err: Error) => {
  console.error('\n  Benchmark failed:', err.message);
  console.error('  Is the server running?  npm run start:dev\n');
  process.exit(1);
});
