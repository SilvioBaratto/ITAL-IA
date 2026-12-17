/** Decides whether a failed attempt is worth repeating. */
export type TransientFailurePredicate = (error: unknown) => boolean;

/** Options for {@link withTransientRetry}. */
export interface TransientRetryOptions {
  /** Total attempts including the first — e.g. `2` means "1 retry". */
  maxAttempts: number;
  /** Delay before each retry, in milliseconds. */
  delayMs: number;
  /** Whether a given failure is transient (worth retrying) or permanent. */
  isRetryable: TransientFailurePredicate;
  /** Called with a retryable failure right before the delay precedes its retry; never called for the final, non-retried failure. */
  onRetry?: (error: unknown, attempt: number) => void;
  /** Overridable so a test can make the retry delay instant instead of waiting it out in real time. */
  sleep?: (ms: number) => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs `operation`, retrying on a transient failure up to
 * `options.maxAttempts - 1` more times with a fixed delay between
 * attempts. No exponential backoff: this project explicitly deferred a
 * full retry/circuit-breaker library to a later decision, and a single
 * fixed-delay retry is enough to absorb one blip on a user-facing request
 * without materially extending its worst case.
 *
 * @param operation - Attempt to run; receives the 1-based attempt number.
 * @param options - Retry budget, the transient-failure predicate, and
 *   hooks for logging/test control.
 * @returns The first successful attempt's result.
 * @throws The failing attempt's error, once a non-retryable error is hit
 *   or the attempt budget is exhausted.
 */
export async function withTransientRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: TransientRetryOptions,
): Promise<T> {
  const sleep = options.sleep ?? defaultSleep;

  for (let attempt = 1; attempt <= options.maxAttempts; attempt++) {
    try {
      return await operation(attempt);
    } catch (error) {
      const isLastAttempt = attempt === options.maxAttempts;
      if (isLastAttempt || !options.isRetryable(error)) {
        throw error;
      }
      options.onRetry?.(error, attempt);
      await sleep(options.delayMs);
    }
  }

  // Unreachable — the loop above always returns or throws before exiting.
  throw new Error('withTransientRetry: exhausted attempts without a result');
}
