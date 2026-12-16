import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap/configure-app';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  // bufferLogs holds bootstrap-time logs until configureApp() installs the
  // custom AppLoggerService, instead of losing them to Nest's default one.
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  configureApp(app, { environment: process.env.NODE_ENV || 'development' });

  const port = process.env.PORT ?? 3005;
  await app.listen(port);
  logger.log(`Application is running on: http://localhost:${port}`);
  logger.log(`Swagger docs: http://localhost:${port}/docs`);
}
bootstrap().catch((error: unknown) => {
  // A rejected bootstrap (e.g. DB unreachable) must crash the process
  // loudly rather than leave an unhandled rejection with no exit code.
  console.error('Failed to bootstrap application', error);
  process.exitCode = 1;
});
