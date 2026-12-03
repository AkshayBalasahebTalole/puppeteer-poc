import { IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class PdfRequestDto {
  @ApiProperty({
    description:
      'Raw HTML to render as PDF. Omit to use the built-in costsheet fixture ' +
      '(row count controlled by PDF_CONSTANTS.COSTSHEET_ROWS).',
    required: false,
    example: '<html><body><h1>Test PDF</h1></body></html>',
  })
  @IsString()
  @IsOptional()
  htmlContent?: string;
}
