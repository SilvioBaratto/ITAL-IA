import { z } from 'zod';
import type { ChatOpenAI } from '@langchain/openai';

/**
 * Structured output contract for the per-comune chunking LLM call (LangChain
 * replacement for the BAML `PageChunkingResult` class in
 * `baml_src/chunking.baml`). Mirrors that class's shape field for field so
 * `chunk-kb.ts` doesn't need to change its downstream mapping.
 */
export const PageChunkingResultSchema = z.object({
  page_title: z
    .string()
    .describe(
      'The comune name, kept exactly as provided in the function input. Not translated, not reformatted.',
    ),
  page_summary: z
    .string()
    .describe(
      "A 1-2 sentence Italian summary of which venues of the given category this file describes in this comune. Example: 'Guida ai principali ristoranti del comune di Aiello del Friuli, inclusi trattorie tradizionali, pizzerie e una pasticceria storica.'",
    ),
  chunks: z
    .array(
      z.object({
        text: z
          .string()
          .describe(
            "The complete venue section as it appears in the source markdown: the heading, the metadata lines (Indirizzo/Telefono/Orari/Prezzi), and the full description paragraph(s). Keep the original Italian voice and structure — do NOT rewrite or summarize. Typical length: 100-500 words.",
          ),
        metadata: z.object({
          section_title: z
            .string()
            .describe(
              "Name of the venue, copied exactly from the markdown H3 heading (without the '### ' prefix). This is the chunk's semantic title.",
            ),
          links: z
            .array(
              z.object({
                text: z
                  .string()
                  .describe(
                    "Anchor text from the markdown link, kept verbatim (no translation). Example: 'sito ufficiale del ristorante'.",
                  ),
                url: z.string().describe('Original URL kept exactly as it appears in the source markdown.'),
              }),
            )
            .describe(
              "Inline hyperlinks that appear inside this venue's description (e.g. a link to the venue's own website). Do NOT include links from the '## Fonti' section at the bottom of the file.",
            ),
          addresses: z
            .array(z.string())
            .describe(
              "Street addresses for this venue. Extract the value after '**Indirizzo:**' verbatim (strip the prefix). Usually exactly one, sometimes zero, rarely more than one.",
            ),
          image_urls: z
            .array(z.string())
            .describe(
              "URLs of meaningful content images if any appear in the venue's section. Per-comune markdown rarely has images — empty array is the common case.",
            ),
          opening_hours: z
            .string()
            .nullable()
            .describe(
              "Value of the '**Orari:**' field if present for this venue, null otherwise. Copy verbatim without the prefix.",
            ),
          prices: z
            .string()
            .nullable()
            .describe(
              "Value of the '**Prezzi:**' (or 'Prezzo medio', 'Fascia di prezzo') field if present for this venue, null otherwise. Copy verbatim without the prefix.",
            ),
        }),
      }),
    )
    .describe('One chunk per venue H3 section. Empty array is valid if the file contains no concrete venues.'),
});

export type PageChunkingResult = z.infer<typeof PageChunkingResultSchema>;

/** Arguments for one {@link chunkPage} call, one per per-comune markdown file. */
export interface ChunkPageInput {
  pageTitle: string;
  category: string;
  sourceUrl: string;
  markdownContent: string;
}

/**
 * Builds the system prompt for one chunking call, porting the chunking
 * rules and context block from `baml_src/chunking.baml`'s system-role
 * prompt with the call's own page title, category and source URL
 * interpolated in place of BAML's `{{ ... }}` mustache syntax.
 */
function buildSystemPrompt(input: Pick<ChunkPageInput, 'pageTitle' | 'category' | 'sourceUrl'>): string {
  return `Sei un redattore esperto di guide turistiche italiane. Il tuo
compito è processare un file markdown che descrive tutti i punti
di interesse di una specifica categoria all'interno di UN singolo
comune italiano, e produrre chunk semanticamente coerenti,
ottimizzati per vector search (RAG).

## Regole di chunking

1. **Un chunk per locale**. Ogni sezione \`### Nome Locale\` diventa
   ESATTAMENTE UN chunk. Il \`text\` del chunk contiene sia le righe
   di metadata (Indirizzo, Telefono, Orari, Prezzi) sia tutta la
   prosa descrittiva del locale. Mai spezzare la descrizione di
   un singolo locale in due chunk, e mai fondere due locali in
   uno stesso chunk.

2. **Salta le sezioni non-POI**. NON creare chunk per:
   - Il paragrafo introduttivo subito dopo \`## {Comune}\` (descrive
     il comune in generale — è contesto, non un POI)
   - Heading H3 generici come "Note sul contesto locale",
     "La Cucina Tradizionale", "Storia del paese", "Conclusione",
     "Sapori locali", "Tradizioni culturali"
   - La sezione finale \`## Fonti\` con la lista di URL delle fonti
     consultate (OpenStreetMap, Wikipedia, Turismo FVG, ecc.)

   Queste sezioni sono utili per un lettore umano ma inquinerebbero
   il retrieval vettoriale.

3. **Niente traduzione, niente riscrittura**. Il contenuto è già
   in italiano ed è stato curato. Copia il testo del locale nel
   campo \`text\` mantenendo voce e struttura originali. Puoi
   normalizzare spazi bianchi eccessivi ma non parafrasare.

4. **Metadata per chunk**:
   - \`section_title\`: il nome del locale esattamente come appare
     nell'heading \`### {nome}\`, senza il prefisso \`###\`. Mantieni
     eventuali parentesi descrittive (es. "Osteria XYZ (Frazione
     Versutta)"). Questo è il titolo semantico del chunk.
   - \`links\`: eventuali URL inline nel testo del locale (tipicamente
     un link al sito/facebook del locale). NON includere URL dalla
     sezione Fonti: quelli sono sorgenti di ricerca, non link del
     POI.
   - \`addresses\`: il valore dopo \`**Indirizzo:**\` copiato verbatim,
     senza il prefisso. Zero o un elemento nella stragrande
     maggioranza dei casi. Se il locale non ha un indirizzo
     esplicito, array vuoto.
   - \`image_urls\`: URL di immagini embedded solo se effettivamente
     presenti nel markdown. Raro in questo dataset — aspettati
     array vuoto quasi sempre.
   - \`opening_hours\`: il valore dopo \`**Orari:**\` se presente,
     null altrimenti. Copia verbatim.
   - \`prices\`: il valore dopo \`**Prezzi:**\` (o "Prezzo medio",
     "Fascia di prezzo") se presente, null altrimenti. Copia
     verbatim.

5. **Page-level fields**:
   - \`page_title\`: riproponi esattamente il nome del comune passato
     in input (${input.pageTitle}). Non tradurre, non modificare.
   - \`page_summary\`: scrivi una frase (max due) in italiano che
     riassuma quali locali della categoria ${input.category} sono
     descritti in questo file per il comune ${input.pageTitle}.
     Esempio: "Guida ai principali ristoranti del comune di
     Aiello del Friuli: trattorie tradizionali friulane, pizzerie
     di quartiere e una pasticceria storica."

6. **Self-contained chunk**. Ogni chunk sarà recuperato
   indipendentemente dagli altri in fase di ricerca. Non presumere
   che il lettore veda anche gli altri chunk del file. Se il nome
   del comune non compare naturalmente nel testo del chunk
   (perché l'autore l'ha omesso), includilo tu una volta in modo
   naturale — per esempio mantenendo la riga Indirizzo che
   tipicamente contiene il CAP e il comune.

7. **Zero chunk è valido**. Se il file non contiene nessuna
   sezione \`### Nome Locale\` concreta (succede con file quasi
   vuoti o fatti solo di contesto), restituisci \`chunks: []\` con
   un page_summary che lo spieghi.

## Contesto della chiamata corrente
- Comune: ${input.pageTitle}
- Categoria POI: ${input.category}
- Source URL interno: ${input.sourceUrl}`;
}

/**
 * Chunks one per-comune deep-research markdown page into one semantic
 * chunk per venue, ready for embedding and upload to the `italia-kb`
 * Qdrant collection. LangChain replacement for the BAML `ChunkPage`
 * function — see `baml_src/chunking.baml` for the retired prompt this
 * was ported from.
 *
 * @param model - Chat model to run the one-shot structured-output call on.
 *   Callers build this once per script run (see `chunk-kb.ts`), not once
 *   per call, since it carries no per-call state.
 * @param input - The comune name, POI category, traceability source URL
 *   and the raw per-comune markdown to chunk.
 * @returns The page-level title/summary plus one chunk per venue section.
 *   An empty `chunks` array is a valid result for pages with no concrete
 *   venues.
 */
export async function chunkPage(
  model: ChatOpenAI,
  input: ChunkPageInput,
): Promise<PageChunkingResult> {
  const structuredModel = model.withStructuredOutput(PageChunkingResultSchema, { strict: true });

  return structuredModel.invoke([
    { role: 'system', content: buildSystemPrompt(input) },
    { role: 'user', content: `Processa il seguente markdown secondo le regole sopra:\n\n${input.markdownContent}` },
  ]);
}
