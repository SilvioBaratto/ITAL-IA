import { ChatMessage, RichContent, StreamChunk } from '../../models/chat.model';

const HISTORY_LIMIT = 20;
const ANNOUNCEMENT_LIMIT = 200;

const noRichContent = (): RichContent => ({
  images: [],
  links: [],
  map_links: [],
  tables: [],
  sources: [],
  item_categories: [],
});

/**
 * @param content - the question
 * @param lang - set when the question comes from a prompt whose language is known
 * @returns the user's message
 */
export function questionMessage(content: string, lang?: string): ChatMessage {
  return { id: crypto.randomUUID(), role: 'user', content, lang };
}

/** An answer of which nothing has arrived yet. */
export function pendingAnswer(): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role: 'assistant',
    content: '',
    richContent: noRichContent(),
    isStreaming: true,
  };
}

/**
 * @param answer - the answer so far
 * @param chunk - the latest part of it
 * @returns the answer with what the chunk brings; what the chunk leaves out stays as it was
 */
export function withChunk(answer: ChatMessage, { data, done }: StreamChunk): ChatMessage {
  const before = answer.richContent ?? noRichContent();
  return {
    ...answer,
    content: data.text ?? answer.content,
    richContent: {
      images: data.images ?? before.images,
      links: data.links ?? before.links,
      map_links: data.map_links ?? before.map_links,
      tables: data.tables ?? before.tables,
      sources: data.sources ?? before.sources,
      item_categories: data.item_categories ?? before.item_categories,
    },
    isStreaming: !done,
  };
}

/**
 * @param answer - an answer of the assistant
 * @returns whether it holds neither text nor anything else that would be shown
 */
export function hasNothingToShow({ content, richContent }: ChatMessage): boolean {
  if (content) return false;
  const { images, links, map_links, tables, sources } = richContent ?? noRichContent();
  return [images, links, map_links, tables, sources].every((items) => items.length === 0);
}

/**
 * @param messages - the conversation
 * @returns what the model is told of it: the latest messages that are complete and say something
 */
export function historyOf(messages: ChatMessage[]): string[] {
  return messages
    .filter((message) => !message.isStreaming && message.content.trim().length > 0)
    .slice(-HISTORY_LIMIT)
    .map((message) => `${message.role}: ${message.content}`);
}

function spokenAnswer(content: string): string {
  if (!content) return '';
  const text = content.replace(/<[^>]*>/g, '');
  const excerpt =
    text.length > ANNOUNCEMENT_LIMIT ? `${text.slice(0, ANNOUNCEMENT_LIMIT)}…` : text;
  return `Risposta dell'assistente: ${excerpt}`;
}

/**
 * @param content - the finished answer
 * @param suggestionCount - how many follow-up questions are offered with it
 * @returns what a screen reader is told once the answer is complete
 */
export function announcementOf(content: string, suggestionCount: number): string {
  const spoken = spokenAnswer(content);
  if (!suggestionCount) return spoken;
  return `${spoken} ${suggestionCount} suggerimenti di follow-up disponibili.`;
}
