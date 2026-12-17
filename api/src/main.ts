import { ConsoleLogger, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import {
  answerUnmatchedRequests,
  configureApp,
  isOpenApiEnabled,
  OPENAPI_PATH,
  setupOpenApi,
} from './app.setup';
import type { BaseEnv } from './config/env.base';

const BOOTSTRAP_LOG_CONTEXT = 'Bootstrap';
const PRODUCTION_ENV = 'production';
const FAILED_START_EXIT_DELAY_MS = 10_000;

// Until the pino logger takes over, Nest writes its own start-up lines, coloured and unstructured
// by default. Production log search needs them as JSON like every other line. The mode is read
// from the process environment because the validated configuration does not exist yet.
function createStartupLogger(): ConsoleLogger | undefined {
  return process.env.NODE_ENV === PRODUCTION_ENV ? new ConsoleLogger({ json: true }) : undefined;
}

async function startApplication(app: NestExpressApplication): Promise<void> {
  const config = app.get<ConfigService, ConfigService<BaseEnv, true>>(ConfigService);
  configureApp(app);
  const docsEnabled = isOpenApiEnabled({
    API_DOCS_ENABLED: config.get('API_DOCS_ENABLED', { infer: true }),
    NODE_ENV: config.get('NODE_ENV', { infer: true }),
  });
  if (docsEnabled) {
    setupOpenApi(app);
  }
  // init() registers the routes, so the unmatched-request handler can go in after all of them.
  await app.init();
  answerUnmatchedRequests(app);
  const port = config.get('PORT', { infer: true });
  await app.listen(port);
  Logger.log(
    `Listening on port ${port}${docsEnabled ? `, API docs at /${OPENAPI_PATH}` : ''}`,
    BOOTSTRAP_LOG_CONTEXT,
  );
}

async function failStartup(app: NestExpressApplication, error: unknown): Promise<void> {
  // A failure before init() leaves the start-up lines, and the fatal line below, in Nest's
  // buffer; without this flush the process would die without a word.
  app.flushLogs();
  Logger.fatal(error instanceof Error ? error : new Error(String(error)), BOOTSTRAP_LOG_CONTEXT);
  process.exitCode = 1;
  // The database pool is already open; closing it lets the process exit with the code set above.
  // Closing can hang while the database is unreachable, and a container that never exits is never
  // restarted, so the exit is also forced after a delay.
  setTimeout(() => process.exit(1), FAILED_START_EXIT_DELAY_MS).unref();
  // A failure to close must not hide the start-up error that caused it.
  await app.close().catch((closeError: unknown) => {
    Logger.error(
      { err: closeError },
      'Closing after a failed start-up also failed',
      BOOTSTRAP_LOG_CONTEXT,
    );
  });
}

async function bootstrap(): Promise<void> {
  // Without abortOnError: false, Nest ends the process itself on a start-up error, before
  // failStartup can print the buffered lines, log one fatal line and close the database pool.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    abortOnError: false,
    logger: createStartupLogger(),
  });
  try {
    await startApplication(app);
  } catch (error) {
    await failStartup(app, error);
  }
}

// NestFactory.create logs its own failure before rethrowing it, so only the exit code is set here.
bootstrap().catch(() => {
  process.exitCode = 1;
});
