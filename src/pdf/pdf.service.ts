import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import { BrowserService } from './browser.service';
import { PDF_CONSTANTS } from './constants/pdf.constants';
import type { PdfGenerateOptions, PdfGenerateResult } from './interfaces/pdf-options.interface';
import type { Page } from 'puppeteer';

@Injectable()
export class PdfService {
  private readonly logger = new Logger(PdfService.name);

  constructor(
    private readonly browserService: BrowserService,
    private readonly config: ConfigService,
  ) {}

  async generate(options: PdfGenerateOptions): Promise<PdfGenerateResult> {
    const fullStart = performance.now();
    const heapBefore = process.memoryUsage().heapUsed;

    const browser = this.browserService.getBrowser();
    let page: Page;
    try {
      page = await browser.newPage();
    } catch (err) {
      this.logger.error('Failed to open new page — browser may have crashed', err);
      throw new InternalServerErrorException('Failed to open browser page');
    }

    try {
      await page.setViewport(PDF_CONSTANTS.VIEWPORT);

      const renderStart = performance.now();

      await page.setContent(options.htmlContent, {
        // domcontentloaded skips load event — web fonts and lazy-loaded images won't be ready.
        // Fine for pure data/CSS PDFs; switch to 'load' if images are added.
        waitUntil: 'domcontentloaded',
        timeout: PDF_CONSTANTS.PAGE_TIMEOUT_MS,
      });

      // page.pdf() returns Uint8Array in Puppeteer 23+; wrap to Buffer for Node APIs
      const buffer = Buffer.from(
        await page.pdf({
          ...PDF_CONSTANTS.PDF_OPTIONS,
          ...(options.pdfOptions ?? {}),
        }),
      );

      const renderTimeMs = performance.now() - renderStart;

      // Chromium JS heap for this page — separate from Node process heap
      const metrics = await page.metrics();
      const chromiumHeapMb = parseFloat(
        ((metrics.JSHeapUsedSize ?? 0) / 1024 / 1024).toFixed(2),
      );

      const outputDir = this.config.get<string>('PDF_OUTPUT_DIR') ?? PDF_CONSTANTS.OUTPUT_DIR;
      await fs.mkdir(outputDir, { recursive: true });

      const filename = options.filename ?? `costsheet-${crypto.randomUUID()}.pdf`;
      const filePath = path.resolve(outputDir, filename);
      await fs.writeFile(filePath, buffer);

      const heapAfter = process.memoryUsage().heapUsed;
      const fullTimeMs = performance.now() - fullStart;

      const result: PdfGenerateResult = {
        buffer,
        filePath,
        fileSizeBytes: buffer.length,
        renderTimeMs: Math.round(renderTimeMs),
        fullTimeMs: Math.round(fullTimeMs),
        nodeHeapDeltaMb: parseFloat(((heapAfter - heapBefore) / 1024 / 1024).toFixed(2)),
        chromiumHeapMb,
      };

      this.logger.log(
        `PDF → ${filename} | render=${result.renderTimeMs}ms full=${result.fullTimeMs}ms ` +
          `size=${(result.fileSizeBytes / 1024).toFixed(1)}KB ` +
          `node_heap_delta=${result.nodeHeapDeltaMb}MB chromium_heap=${result.chromiumHeapMb}MB`,
      );

      return result;
    } finally {
      await page.close();
    }
  }
}
