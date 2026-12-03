import { Body, Controller, Post, Query, Res } from '@nestjs/common';
import * as path from 'path';
import {
  ApiBody,
  ApiOperation,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import { PdfService } from './pdf.service';
import { TemplateService } from './template.service';
import { PdfRequestDto } from './dto/pdf-request.dto';
import { PdfResponseDto } from './dto/pdf-response.dto';

@ApiTags('pdf')
@Controller('poc')
export class PdfController {
  constructor(
    private readonly templateService: TemplateService,
    private readonly pdfService: PdfService,
  ) {}

  @Post('pdf')
  @ApiOperation({
    summary: 'Generate a PDF',
    description:
      'Renders HTML to PDF using a shared Chromium instance. ' +
      'Default: returns PDF binary as a file download (use curl -o or browser). ' +
      'Add **?json=true** to return metrics as JSON instead — useful for testing in Swagger UI. ' +
      'Omit htmlContent to use the built-in costsheet fixture (1370 rows, ~50 pages).',
  })
  @ApiQuery({
    name: 'json',
    required: false,
    type: Boolean,
    description: 'Return timing metrics as JSON instead of PDF binary. Useful for Swagger UI testing. Note: ?json (no value) also triggers JSON mode.',
  })
  @ApiBody({ type: PdfRequestDto, required: false })
  @ApiProduces('application/pdf', 'application/json')
  @ApiResponse({
    status: 200,
    description:
      'PDF binary (default) or JSON metrics (?json=true). ' +
      'Timing headers always present: X-Render-Time-Ms, X-Full-Time-Ms, X-File-Size-Kb, X-Node-Heap-Delta-Mb, X-Chromium-Heap-Mb.',
    type: PdfResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid request body.' })
  @ApiResponse({ status: 500, description: 'Chromium render error.' })
  async generatePdf(
    @Body() dto: PdfRequestDto,
    @Query('json') jsonMode: string,
    @Res() res: Response,
  ): Promise<void> {
    // TRUSTED INPUT ONLY — sanitize before opening to external callers.
    const html = dto.htmlContent ?? this.templateService.render();
    const result = await this.pdfService.generate({ htmlContent: html });

    const metricHeaders = {
      'X-Render-Time-Ms':      String(result.renderTimeMs),
      'X-Full-Time-Ms':        String(result.fullTimeMs),
      'X-File-Size-Kb':        String(Math.round(result.fileSizeBytes / 1024)),
      'X-Node-Heap-Delta-Mb':  String(result.nodeHeapDeltaMb),
      'X-Chromium-Heap-Mb':    String(result.chromiumHeapMb),
    };

    if (jsonMode === 'true' || jsonMode === '') {
      // ?json=true — return metrics as JSON (Swagger UI friendly)
      res.status(200).set(metricHeaders).json({
        success: true,
        filePath: result.filePath,
        fileSizeKb: Math.round(result.fileSizeBytes / 1024),
        renderTimeMs: result.renderTimeMs,
        fullTimeMs: result.fullTimeMs,
        nodeHeapDeltaMb: result.nodeHeapDeltaMb,
        chromiumHeapMb: result.chromiumHeapMb,
      });
    } else {
      // default — return PDF binary as file download
      res
        .status(200)
        .set({
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${path.basename(result.filePath)}"`,
          'Content-Length': result.fileSizeBytes,
          ...metricHeaders,
        })
        .send(result.buffer);
    }
  }
}
