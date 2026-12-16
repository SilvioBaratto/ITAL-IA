import { Injectable, Logger } from '@nestjs/common';
import { ChatRequestDto, StreamChunkDto } from './dto/chat.dto';
import {
  ChatGraphService,
  type ChatGraphInput,
  type ChatGraphEvent,
} from './graph/chat-graph.service';

/**
 * Slug → display name for the 20 Italian regions. Kept inline rather than
 * fetched from Prisma because (a) the list is stable, (b) this runs on every
 * chat turn and we don't want an extra DB round-trip, and (c) Region.name
 * in the DB must match these values anyway (they're seeded from the same
 * source of truth).
 */
const REGION_DISPLAY_NAMES: Record<string, string> = {
  piemonte: 'Piemonte',
  'valle-d-aosta': "Valle d'Aosta",
  lombardia: 'Lombardia',
  'trentino-alto-adige': 'Trentino-Alto Adige',
  veneto: 'Veneto',
  'friuli-venezia-giulia': 'Friuli Venezia Giulia',
  liguria: 'Liguria',
  'emilia-romagna': 'Emilia-Romagna',
  toscana: 'Toscana',
  umbria: 'Umbria',
  marche: 'Marche',
  lazio: 'Lazio',
  abruzzo: 'Abruzzo',
  molise: 'Molise',
  campania: 'Campania',
  puglia: 'Puglia',
  basilicata: 'Basilicata',
  calabria: 'Calabria',
  sicilia: 'Sicilia',
  sardegna: 'Sardegna',
};

const DEFAULT_REGION_SLUG = 'friuli-venezia-giulia';

/**
 * Normalize whatever the frontend sends into the canonical slug form stored
 * in Qdrant payloads. Accepts either `"friuli-venezia-giulia"` or
 * `"Friuli Venezia Giulia"` and returns the slug. Falls back to the default
 * region slug if the input is missing or unrecognized.
 *
 * The slug form matters: Qdrant stores `region: 'friuli-venezia-giulia'`
 * in each payload, and a filter with the display name silently matches
 * nothing. Before this helper existed, the chatbot got lucky because the
 * collection was ~100% one region — with multi-region data it would have
 * been a real bug.
 */
function toRegionSlug(input: string | undefined): string {
  if (!input) return DEFAULT_REGION_SLUG;

  // Already a slug (lowercase, hyphens, no spaces)
  if (/^[a-z]+(-[a-z]+)*$/.test(input)) {
    return input in REGION_DISPLAY_NAMES ? input : DEFAULT_REGION_SLUG;
  }

  // Display name form — normalize: lowercase, strip accents, replace
  // apostrophes and spaces with hyphens. Covers "Valle d'Aosta" → "valle-d-aosta"
  // and "Emilia-Romagna" → "emilia-romagna". Must match both the ASCII
  // apostrophe (U+0027) and the typographic right single quote (U+2019) —
  // iOS/macOS smart punctuation sends the latter.
  const normalized = input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['\u2019]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return normalized in REGION_DISPLAY_NAMES ? normalized : DEFAULT_REGION_SLUG;
}

function regionDisplayName(slug: string): string {
  return REGION_DISPLAY_NAMES[slug] ?? 'Italia';
}

function buildRequestDatetime(): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString('it-IT', {
    timeZone: 'Europe/Rome',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('it-IT', {
    timeZone: 'Europe/Rome',
    hour: '2-digit',
    minute: '2-digit',
  });
  const hour = parseInt(
    new Date().toLocaleString('en-US', { timeZone: 'Europe/Rome', hour: 'numeric', hour12: false }),
    10,
  );
  let fascia: string;
  if (hour >= 6 && hour < 12) fascia = 'mattina';
  else if (hour >= 12 && hour < 14) fascia = 'mezzogiorno';
  else if (hour >= 14 && hour < 19) fascia = 'pomeriggio';
  else if (hour >= 19 && hour < 23) fascia = 'sera';
  else fascia = 'notte';
  return `${dateStr}, ore ${timeStr} (${fascia})`;
}

@Injectable()
export class ChatbotService {
  private readonly logger = new Logger(ChatbotService.name);

  constructor(private readonly chatGraph: ChatGraphService) {}

  async *streamChat(
    request: ChatRequestDto,
    // No current consumer. Kept so the controller's call site doesn't need
    // a signature change if per-user personalization is added later.
    userId?: string,
    signal?: AbortSignal,
  ): AsyncGenerator<StreamChunkDto> {
    try {
      const input = buildGraphInput(request);
      for await (const event of this.chatGraph.stream(input, signal)) {
        yield toStreamChunk(event);
      }
    } catch (error) {
      this.logger.error(`Stream chat error: ${error}`);
      yield {
        type: 'error',
        data: {
          text: 'Mi dispiace, si è verificato un errore. Riprova più tardi.',
        },
        done: true,
      };
    }
  }
}

/**
 * Builds the graph's input from a chat request: resolves the region slug
 * (for Qdrant) and display name (for LLM prompts) from a single source of
 * truth, and renders the user's location, if any, into the Italian
 * sentence the RAG-answer prompt expects.
 */
function buildGraphInput(request: ChatRequestDto): ChatGraphInput {
  const regionSlug = toRegionSlug(request.region);
  const regionDisplay = regionDisplayName(regionSlug);

  const userLocationStr = request.comune_name
    ? `L'utente si trova a ${request.comune_name}`
    : request.user_location
      ? `Lat ${request.user_location.latitude.toFixed(5)}, Lon ${request.user_location.longitude.toFixed(5)} (precisione: ~${Math.round(request.user_location.accuracy)}m)`
      : null;

  return {
    question: request.user_question,
    regionSlug,
    regionDisplay,
    requestDatetime: buildRequestDatetime(),
    conversationHistory: request.conversation_history?.messages ?? [],
    userLocation: userLocationStr,
    requestComune: request.comune_name ?? null,
  };
}

/** Maps one `ChatGraphEvent` to the SSE chunk shape the controller writes. */
function toStreamChunk(event: ChatGraphEvent): StreamChunkDto {
  if (event.kind === 'text') {
    return { type: 'partial', data: { text: event.text }, done: false };
  }
  if (event.kind === 'field') {
    return {
      type: 'partial',
      data: { [event.field]: event.value } as StreamChunkDto['data'],
      done: false,
    };
  }
  return { type: 'complete', data: event.answer, done: true };
}
