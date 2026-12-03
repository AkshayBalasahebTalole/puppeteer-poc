import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';

describe('PdfController (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.enableShutdownHooks();
    await app.init();
  }, 30_000);

  afterAll(async () => {
    await app.close();
  }, 15_000);

  it('POST /poc/pdf → 200 with timing data using default costsheet', async () => {
    const res = await request(app.getHttpServer())
      .post('/poc/pdf?json')
      .send({})
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(typeof res.body.renderTimeMs).toBe('number');
    expect(typeof res.body.fullTimeMs).toBe('number');
    expect(res.body.fileSizeKb).toBeGreaterThan(0);
    expect(res.body.renderTimeMs).toBeGreaterThan(0);
  }, 30_000);

  it('POST /poc/pdf → 200 with custom htmlContent', async () => {
    const html = `
      <!DOCTYPE html>
      <html><head><style>@page { size: A4; }</style></head>
      <body><h1>Custom PDF Test</h1><p>Galaxy Weblinks POC</p></body>
      </html>
    `;
    const res = await request(app.getHttpServer())
      .post('/poc/pdf?json')
      .send({ htmlContent: html })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.fileSizeKb).toBeGreaterThan(0);
  }, 30_000);

  it('POST /poc/pdf → 400 on invalid body shape', async () => {
    await request(app.getHttpServer())
      .post('/poc/pdf')
      .send({ htmlContent: 12345 }) // wrong type
      .expect(400);
  }, 15_000);
});
