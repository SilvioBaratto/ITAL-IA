import { AsyncLocalStorage } from 'node:async_hooks';

interface RequestContextStore {
  requestId: string;
}

/**
 * Carries the per-request correlation id across the async call chain that
 * handles one HTTP request. Entered once by {@link RequestIdMiddleware} so
 * that every subsequent guard, interceptor, controller and service — and
 * crucially every `Logger` call they make — can recover the id without a
 * parameter threaded through each call site.
 */
export const requestContextStorage = new AsyncLocalStorage<RequestContextStore>();

/**
 * Returns the correlation id of the HTTP request currently being handled.
 *
 * @returns the request id, or `undefined` when called outside a request
 *   (e.g. during application bootstrap or in a background job).
 */
export function getCurrentRequestId(): string | undefined {
  return requestContextStorage.getStore()?.requestId;
}
