export const PDF_CONSTANTS = {
  PAGE_TIMEOUT_MS: 30_000,
  VIEWPORT: { width: 1280, height: 900 },
  PDF_OPTIONS: {
    format: 'A4' as const,
    landscape: true,
    printBackground: true,
    margin: {
      top: '15mm',
      right: '10mm',
      bottom: '15mm',
      left: '10mm',
    },
  },
  OUTPUT_DIR: 'output',
  // Number of line items in the benchmark costsheet fixture.
  // Change here to test different page-count scenarios (1370 ≈ 50 pages, 3000 ≈ 110 pages).
  COSTSHEET_ROWS: 1370,
} as const;
