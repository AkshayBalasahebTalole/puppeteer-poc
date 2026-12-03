import { Injectable, InternalServerErrorException, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import puppeteer, { Browser } from 'puppeteer';

@Injectable()
export class BrowserService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BrowserService.name);
  private browser: Browser | null = null;

  async onModuleInit(): Promise<void> {
    this.logger.log('Launching Chromium...');
    this.browser = await puppeteer.launch({
      headless: true,
      args: [
        '--no-sandbox',          // safe only inside Docker/non-root container
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--font-render-hinting=none',
      ],
    });
    this.logger.log(`Chromium ready (pid ${this.browser.process()?.pid ?? 'unknown'})`);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.logger.log('Chromium closed');
    }
  }

  getBrowser(): Browser {
    if (!this.browser) {
      throw new InternalServerErrorException('BrowserService: browser not initialized');
    }
    return this.browser;
  }
}
