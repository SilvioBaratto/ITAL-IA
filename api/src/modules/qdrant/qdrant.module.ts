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
    // same instance — code injecting the concrete `QdrantService` and
    // code injecting via `QDRANT_SERVICE`/`IQdrantService` both see one
    // Qdrant connection, not two. `scripts/debug-retrieval.ts` builds its
    // own standalone module and isn't a consumer of this one.
    { provide: QDRANT_SERVICE, useExisting: QdrantService },
  ],
  exports: [QdrantService, QDRANT_SERVICE, EmbeddingsClientService],
})
export class QdrantModule {}
