import type { PDFOptions } from 'puppeteer';

export interface PdfGenerateOptions {
  htmlContent: string;
  pdfOptions?: Partial<PDFOptions>;
  filename?: string;
}

export interface PdfGenerateResult {
  buffer: Buffer;
  filePath: string;
  fileSizeBytes: number;
  renderTimeMs: number;
  fullTimeMs: number;
  nodeHeapDeltaMb: number;
  chromiumHeapMb: number;
}
