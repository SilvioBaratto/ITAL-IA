import { LoggerService, LogLevel } from '@nestjs/common';
import { getCurrentRequestId } from './request-context';

const ALL_LOG_LEVELS: readonly LogLevel[] = ['error', 'warn', 'log', 'debug', 'verbose', 'fatal'];

// Applied only when LOG_LEVEL is unset or unparseable; read once at process
// startup, so changing LOG_LEVEL still needs a restart to take effect.
const PRODUCTION_DEFAULT_LEVELS: readonly LogLevel[] = ['error', 'warn', 'log'];
const DEVELOPMENT_DEFAULT_LEVELS: readonly LogLevel[] = ['error', 'warn', 'log', 'debug'];

// NestJS's own ConsoleLogger uses this same heuristic to tell an error stack
// trace apart from a context string when both are passed positionally.
const STACK_TRACE_PATTERN = /\n\s+at .+:\d+:\d+/;

/** One line of structured log output, serialized as-is to stdout/stderr. */
interface LogLine {
  timestamp: string;
  level: LogLevel;
  message: string;
  context?: string;
  requestId?: string;
  stack?: string;
}

/**
 * Parses the desired runtime log levels from `LOG_LEVEL` (comma-separated,
 * e.g. "error,warn,log,debug"), falling back to a sensible default per
 * environment when the variable is absent or contains no recognized level.
 */
function resolveConfiguredLevels(): LogLevel[] {
  const raw = process.env.LOG_LEVEL;
  if (raw) {
    const parsed = raw
      .split(',')
      .map((level) => level.trim().toLowerCase())
      .filter((level): level is LogLevel => ALL_LOG_LEVELS.includes(level as LogLevel));
    if (parsed.length > 0) {
      return parsed;
    }
  }
  return process.env.NODE_ENV === 'production'
    ? [...PRODUCTION_DEFAULT_LEVELS]
    : [...DEVELOPMENT_DEFAULT_LEVELS];
}

/**
 * NestJS `LoggerService` that emits one JSON object per line instead of
 * Nest's default colorized text, and stamps every line with the current
 * request's correlation id (via {@link getCurrentRequestId}) when one is
 * active. Replaces every `Logger` call site's output app-wide once wired
 * through `app.useLogger()` — no call site needs to change.
 */
export class AppLoggerService implements LoggerService {
  private levels: Set<LogLevel>;

  constructor() {
    this.levels = new Set(resolveConfiguredLevels());
  }

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.writeIfEnabled('log', message, optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.writeIfEnabled('warn', message, optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.writeIfEnabled('debug', message, optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.writeIfEnabled('verbose', message, optionalParams);
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.writeIfEnabled('fatal', message, optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    if (!this.isLevelEnabled('error')) {
      return;
    }
    const { stack, context } = this.splitErrorParams(optionalParams);
    this.write({
      timestamp: new Date().toISOString(),
      level: 'error',
      message: this.stringifyMessage(message),
      ...(context !== undefined && { context }),
      ...(stack !== undefined && { stack }),
      ...this.requestIdField(),
    });
  }

  setLogLevels(levels: LogLevel[]): void {
    this.levels = new Set(levels);
  }

  isLevelEnabled(level: LogLevel): boolean {
    return this.levels.has(level);
  }

  private writeIfEnabled(level: LogLevel, message: unknown, optionalParams: unknown[]): void {
    if (!this.isLevelEnabled(level)) {
      return;
    }
    const context = this.extractContext(optionalParams);
    this.write({
      timestamp: new Date().toISOString(),
      level,
      message: this.stringifyMessage(message),
      ...(context !== undefined && { context }),
      ...this.requestIdField(),
    });
  }

  private requestIdField(): { requestId: string } | Record<string, never> {
    const requestId = getCurrentRequestId();
    return requestId !== undefined ? { requestId } : {};
  }

  // Nest's `Logger` instances append their own `context` as the last
  // positional argument before delegating to the globally registered
  // LoggerService — see `@nestjs/common`'s `Logger.log`/`.warn`/etc.
  private extractContext(optionalParams: unknown[]): string | undefined {
    if (optionalParams.length === 0) {
      return undefined;
    }
    const last = optionalParams[optionalParams.length - 1];
    return typeof last === 'string' ? last : undefined;
  }

  private splitErrorParams(optionalParams: unknown[]): { stack?: string; context?: string } {
    if (optionalParams.length === 0) {
      return {};
    }
    if (optionalParams.length === 1) {
      const [only] = optionalParams;
      if (typeof only !== 'string') {
        return {};
      }
      return STACK_TRACE_PATTERN.test(only) ? { stack: only } : { context: only };
    }
    const [stack, context] = optionalParams;
    return {
      stack: typeof stack === 'string' ? stack : undefined,
      context: typeof context === 'string' ? context : undefined,
    };
  }

  private stringifyMessage(message: unknown): string {
    if (typeof message === 'string') {
      return message;
    }
    if (message instanceof Error) {
      return message.message;
    }
    try {
      return JSON.stringify(message);
    } catch {
      return String(message);
    }
  }

  private write(line: LogLine): void {
    const output = `${JSON.stringify(line)}\n`;
    const isErrorLevel =
      line.level === 'error' || line.level === 'warn' || line.level === 'fatal';
    const stream = isErrorLevel ? process.stderr : process.stdout;
    stream.write(output);
  }
}
