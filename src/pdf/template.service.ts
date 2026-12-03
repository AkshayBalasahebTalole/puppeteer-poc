import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PDF_CONSTANTS } from './constants/pdf.constants';

/**
 * Responsible for producing the final HTML string passed to PdfService.
 *
 * POC: reads static fixture and injects constants via {{placeholder}} replacement.
 * Real project: swap body of render() to call Handlebars / Nunjucks with live data.
 * BrowserService and PdfService need zero changes when this service is replaced.
 */
@Injectable()
export class TemplateService {
  private readonly fixtureHtml: string;

  constructor() {
    const templatePath = path.join(__dirname, 'templates', 'costsheet.html');
    let raw: string;
    try {
      raw = fs.readFileSync(templatePath, 'utf-8');
    } catch (err) {
      throw new Error(`TemplateService: cannot read template at ${templatePath}: ${(err as Error).message}`);
    }
    this.fixtureHtml = raw.replaceAll(
      '{{COSTSHEET_ROWS}}',
      String(PDF_CONSTANTS.COSTSHEET_ROWS),
    );
  }

  /**
   * POC implementation — returns the static costsheet fixture.
   *
   * Real project signature (example with Handlebars):
   *   async render(templateName: string, data: CostsheetDto): Promise<string>
   */
  render(): string {
    return this.fixtureHtml;
  }
}
