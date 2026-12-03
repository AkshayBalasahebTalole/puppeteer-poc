import { Module } from '@nestjs/common';
import { PdfController } from './pdf.controller';
import { PdfService } from './pdf.service';
import { BrowserService } from './browser.service';
import { TemplateService } from './template.service';

@Module({
  controllers: [PdfController],
  providers: [BrowserService, TemplateService, PdfService],
  exports: [PdfService, TemplateService],
})
export class PdfModule {}
