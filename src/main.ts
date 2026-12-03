import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import * as os from 'os';

function getLocalIp(): string {
  const interfaces = os.networkInterfaces();
  for (const iface of Object.values(interfaces)) {
    for (const addr of iface ?? []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        return addr.address;
      }
    }
  }
  return 'localhost';
}

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  // Allow Swagger UI (browser) to call the API from any origin.
  // exposeHeaders lets the browser read the custom X-* metric headers.
  app.enableCors({
    origin: '*',
    exposedHeaders: [
      'X-Render-Time-Ms',
      'X-Full-Time-Ms',
      'X-File-Size-Kb',
      'X-Node-Heap-Delta-Mb',
      'X-Chromium-Heap-Mb',
    ],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3001);
  const localIp = getLocalIp();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('PDF Generation POC')
    .setDescription(
      'NestJS + Puppeteer PDF benchmark API. ' +
      'POST /poc/pdf renders a dense costsheet HTML to PDF and returns timing metrics.',
    )
    .setVersion('0.0.1')
    .addTag('pdf', 'PDF generation endpoints')
    // Swagger "Try it out" sends requests from the browser — must point to real server IP
    .addServer(`http://${localIp}:${port}`, 'Local server')
    .addServer(`http://localhost:${port}`, 'Localhost (same machine only)')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      defaultModelsExpandDepth: 2,
      defaultModelExpandDepth: 2,
    },
  });

  await app.listen(port, '0.0.0.0');
  logger.log(`Application  → http://${localIp}:${port}`);
  logger.log(`Swagger UI   → http://${localIp}:${port}/api`);
  logger.log(`OpenAPI JSON → http://${localIp}:${port}/api-json`);
}

bootstrap();
