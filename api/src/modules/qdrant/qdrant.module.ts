import { Global, Module } from '@nestjs/common';
import { EmbeddingsClientService } from './embeddings-client.service';
import { QdrantService } from './qdrant.service';
import { QDRANT_SERVICE } from './qdrant.tokens';

@Global()
@Module({
  providers: [
    EmbeddingsClientService,
    QdrantService,
    // `useExisting` so the concrete class and the token resolve to the
    // same instance — existing code that still injects `QdrantService`
    // directly (e.g. scripts/debug-retrieval.ts) and new code injecting
    // via `QDRANT_SERVICE` both see one Qdrant connection.
    { provide: QDRANT_SERVICE, useExisting: QdrantService },
  ],
  exports: [QdrantService, QDRANT_SERVICE, EmbeddingsClientService],
})
export class QdrantModule {}
