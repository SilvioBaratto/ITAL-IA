/**
 * Vercel serverless entry point.
 *
 * NestJS is bootstrapped once per cold start and the underlying Express
 * instance is reused across invocations within the same function container.
 * This avoids repeated bootstrap overhead and keeps Prisma connections alive
 * between warm requests.
 */
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import express, { Express } from 'express';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap/configure-app';

let cachedApp: Express | null = null;

async function createExpressApp(): Promise<Express> {
  const logger = new Logger('ServerlessBootstrap');
  const expressInstance = express();
  const adapter = new ExpressAdapter(expressInstance);

  // bufferLogs holds bootstrap-time logs until configureApp() installs the
  // custom AppLoggerService, which decides the enabled levels itself from
  // LOG_LEVEL — this entry point no longer needs its own opinion on them.
  const app = await NestFactory.create(AppModule, adapter, {
    bufferLogs: true,
  });

  configureApp(app, { environment: process.env.NODE_ENV ?? 'production' });

  await app.init();

  logger.log('NestJS application initialised for serverless runtime');
  return expressInstance;
}

/**
 * Returns the cached Express app, bootstrapping NestJS on the first call of
 * a given function container (cold start) and reusing it on every warm
 * invocation after that.
 */
export async function getApp(): Promise<Express> {
  if (!cachedApp) {
    cachedApp = await createExpressApp();
  }
  return cachedApp;
}
