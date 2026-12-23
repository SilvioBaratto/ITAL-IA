import { CHAT_ITEM_CATEGORIES, RichChatResponse, StreamChunk } from '../models/chat.model';

const EVENT_PREFIX = 'data: ';
const KNOWN_CATEGORIES: readonly unknown[] = CHAT_ITEM_CATEGORIES;
const CHUNK_TYPES: unknown[] = ['partial', 'complete', 'error'];
const WEB_PROTOCOLS = ['http:', 'https:'];
// Says nothing of the line itself, which holds what the model wrote.
const UNUSABLE_EVENT_MESSAGE = 'Malformed chat stream event';

type Check = (value: unknown) => boolean;

/** A chunk as it travels: an error may come without any data. */
type SentChunk = Omit<StreamChunk, 'data'> & { data?: StreamChunk['data'] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isText: Check = (value) => typeof value === 'string';

// A relative address stays within the app; the API itself only sends absolute web addresses.
function isWebAddress(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    return WEB_PROTOCOLS.includes(new URL(value, document.baseURI).protocol);
  } catch {
    return false;
  }
}

function isListOf(check: Check): Check {
  return (value) => Array.isArray(value) && value.every(check);
}

function hasFields(fields: Record<string, Check>): Check {
  return (value) =>
    isRecord(value) && Object.entries(fields).every(([name, check]) => check(value[name]));
}

// Of an item's fields, only those that would throw or end up in an address are checked.
const DATA_CHECKS: Record<keyof RichChatResponse, Check> = {
  text: isText,
  images: isListOf(hasFields({ url: isWebAddress, alt: isText })),
  links: isListOf(hasFields({ text: isText, url: isWebAddress })),
  map_links: isListOf(hasFields({ place_name: isText, maps_url: isWebAddress })),
  tables: isListOf(hasFields({ headers: Array.isArray, rows: isListOf(Array.isArray) })),
  sources: isListOf(hasFields({ url: isWebAddress })),
  // The category is not checked here: an unknown one must not cost the whole answer.
  item_categories: isListOf(hasFields({ name: isText })),
};

function isData(data: unknown): boolean {
  if (!isRecord(data)) return false;
  return Object.entries(DATA_CHECKS).every(
    ([name, check]) => data[name] === undefined || check(data[name]),
  );
}

function isSentChunk(value: unknown): value is SentChunk {
  if (!isRecord(value) || typeof value['done'] !== 'boolean') return false;
  if (!CHUNK_TYPES.includes(value['type'])) return false;
  if (value['type'] === 'error' && value['data'] === undefined) return true;
  return isData(value['data']);
}

function withKnownCategories(data: StreamChunk['data']): StreamChunk['data'] {
  const { item_categories } = data;
  if (!item_categories) return data;
  const known = item_categories.filter(({ category }) => KNOWN_CATEGORIES.includes(category));
  return { ...data, item_categories: known };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Not passed on: the parser's own message quotes the text.
    return undefined;
  }
}

/**
 * Reads one line of the chat's server-sent events. What it carries comes from the model, so its
 * shape is checked before the app relies on it.
 *
 * @param line - a line of the response, without its newline
 * @returns the chunk it carries, without the item categories the app does not know, or `null` for a
 *   line that is no event
 * @throws when the line is an event that does not carry a chunk the app can use; the error does not
 *   repeat what the line held
 */
export function readChunk(line: string): StreamChunk | null {
  const event = line.trim();
  if (!event.startsWith(EVENT_PREFIX)) return null;
  const chunk = parseJson(event.slice(EVENT_PREFIX.length));
  if (!isSentChunk(chunk)) throw new Error(UNUSABLE_EVENT_MESSAGE);
  return { ...chunk, data: withKnownCategories(chunk.data ?? {}) };
}
