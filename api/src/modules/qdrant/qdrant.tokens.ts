/**
 * DI token for `IQdrantService`. Inject with `@Inject(QDRANT_SERVICE)` so
 * consumers depend on the interface rather than the concrete
 * `QdrantService` — which would otherwise force their tests to mock the
 * `@qdrant/js-client-rest` client directly. Mirrors `CHAT_MODEL` in
 * `llm.tokens.ts`.
 */
export const QDRANT_SERVICE = Symbol('QDRANT_SERVICE');
