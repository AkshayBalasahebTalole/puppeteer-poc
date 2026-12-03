import { ApiProperty } from '@nestjs/swagger';

export class PdfResponseDto {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({
    description: 'Absolute path of the saved PDF file on disk.',
    example: '/opt/data/.../output/costsheet-1796279027828.pdf',
  })
  filePath: string;

  @ApiProperty({ description: 'PDF file size in kilobytes.', example: 6911 })
  fileSizeKb: number;

  @ApiProperty({
    description:
      'Chromium render time only: page.setContent() start → page.pdf() returns (ms).',
    example: 3783,
  })
  renderTimeMs: number;

  @ApiProperty({
    description:
      'Full server time: request handler entry → fs.writeFile completes (ms).',
    example: 3859,
  })
  fullTimeMs: number;

  @ApiProperty({
    description:
      'Node.js heap used delta (MB). Noisy due to GC; large values indicate GC cycle, not a leak.',
    example: 1.37,
  })
  nodeHeapDeltaMb: number;

  @ApiProperty({
    description:
      "Chromium JS heap for the page (MB) via page.metrics().JSHeapUsedSize. Reflects DOM size.",
    example: 2.26,
  })
  chromiumHeapMb: number;
}
