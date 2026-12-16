/**
 * Retrieval-quality inspector — ad-hoc debug tool, run manually; not part
 * of the app's runtime (CI still lints and format-checks it, like every
 * other file under scripts/).
 *
 * Shows the FULL ranked Qdrant result for a query WITH cosine scores, INCLUDING
 * the sub-threshold matches the runtime QdrantService.search() hides — so you can
 * judge chunk relevance and tune QDRANT_SCORE_THRESHOLD.
 *
 *   cd api
 *   npx ts-node -r tsconfig-paths/register scripts/debug-retrieval.ts "Musei a Trieste" --region friuli-venezia-giulia
 *
 * Flags: --region <slug>  --category <A,B>  --comune <Name>  --limit <N>  --threshold <0..1>  --full
 */
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { QdrantClient } from '@qdrant/js-client-rest';
import { EmbeddingsClientService } from '../src/modules/qdrant/embeddings-client.service';
import { QdrantService } from '../src/modules/qdrant/qdrant.service';
import type { ItaliaKBPayload } from '../src/modules/qdrant/schemas/italia-kb-payload.schema';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  providers: [EmbeddingsClientService, QdrantService],
})
class DebugModule {}

const DEFAULT_LIMIT = 15;
const DEFAULT_DEBUG_THRESHOLD = 0; // 0 = show everything, including sub-threshold rows
const DEFAULT_RUNTIME_THRESHOLD = 0.3; // mirrors api/.env.example's QDRANT_SCORE_THRESHOLD default
const TEXT_PREVIEW_LENGTH = 110;

const getArgValue = (name: string): string | undefined => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
};
const hasFlag = (name: string): boolean => process.argv.includes(`--${name}`);

async function main(): Promise<void> {
  const query = process.argv[2];
  if (!query || query.startsWith('--')) {
    console.error(
      'Usage: ts-node scripts/debug-retrieval.ts "<query>" [--region slug] [--category A,B] [--comune Name] [--limit N] [--threshold 0..1] [--full]',
    );
    process.exit(1);
  }
  const region = getArgValue('region');
  const categories = getArgValue('category')
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const comune = getArgValue('comune');
  const limit = parseInt(getArgValue('limit') ?? String(DEFAULT_LIMIT), 10);
  const debugThreshold = parseFloat(getArgValue('threshold') ?? String(DEFAULT_DEBUG_THRESHOLD));
  const full = hasFlag('full');

  const ctx = await NestFactory.createApplicationContext(DebugModule, { logger: false });
  const qdrant = ctx.get(QdrantService);
  const runtimeCutoff = parseFloat(
    process.env.QDRANT_SCORE_THRESHOLD ?? String(DEFAULT_RUNTIME_THRESHOLD),
  );

  const vector = await qdrant.embed(query);
  const client = new QdrantClient({
    url: process.env.QDRANT_URL as string,
    apiKey: process.env.QDRANT_API_KEY as string,
  });

  const must: Record<string, unknown>[] = [];
  if (region) must.push({ key: 'region', match: { value: region } });
  if (categories?.length) must.push({ key: 'category', match: { any: categories } });
  if (comune) must.push({ key: 'comune_name', match: { value: comune } });

  const res = await client.search(process.env.QDRANT_COLLECTION_NAME as string, {
    vector,
    limit,
    score_threshold: debugThreshold,
    with_payload: true,
    filter: must.length ? { must } : undefined,
  });

  console.log(`\nQuery:   "${query}"`);
  console.log(
    `Filter:  region=${region ?? '-'}  category=${categories?.join('|') ?? '-'}  comune=${comune ?? '-'}`,
  );
  console.log(
    `Cutoff:  QDRANT_SCORE_THRESHOLD=${runtimeCutoff}  (rows >= cutoff are what the runtime passes to the LLM)`,
  );
  console.log(`Showing: top ${limit} at debug threshold ${debugThreshold}\n`);

  if (res.length === 0) {
    console.log('No results (even at threshold 0). Check the region filter / collection.');
    await ctx.close();
    return;
  }

  res.forEach((result, i) => {
    const payload = result.payload as unknown as ItaliaKBPayload;
    const pass = result.score >= runtimeCutoff ? 'PASS' : 'drop';
    const text = (payload.text ?? '').replace(/\s+/g, ' ');
    console.log(
      `#${String(i + 1).padStart(2)}  ${result.score.toFixed(4)}  [${pass}]  ${payload.comune_name ?? '-'} · ${payload.category ?? '-'} · ${payload.section_title || payload.page_title || '-'}`,
    );
    console.log(`      ${full ? text : text.slice(0, TEXT_PREVIEW_LENGTH)}`);
  });

  const passed = res.filter((r) => r.score >= runtimeCutoff).length;
  console.log(
    `\n${passed}/${res.length} above the ${runtimeCutoff} cutoff → reach the LLM. Top score ${res[0].score.toFixed(4)}, lowest shown ${res[res.length - 1].score.toFixed(4)}.`,
  );
  await ctx.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
