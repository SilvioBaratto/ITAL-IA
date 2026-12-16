import * as fc from 'fast-check';
import {
  AssemblerEvent,
  RagAnswerFieldAssemblyError,
  RagAnswerStreamAssembler,
} from './rag-answer-stream.assembler';
import type { RagAnswerLlm } from './schemas/rag-answer.schema';

/** Splits a string into consecutive chunks at the given character offsets. */
function splitAt(str: string, points: number[]): string[] {
  const boundaries = Array.from(
    new Set(points.map((point) => Math.min(Math.max(point, 0), str.length))),
  ).sort((a, b) => a - b);

  const chunks: string[] = [];
  let previous = 0;
  for (const boundary of boundaries) {
    chunks.push(str.slice(previous, boundary));
    previous = boundary;
  }
  chunks.push(str.slice(previous));
  return chunks;
}

const SAVED_ITEM_CATEGORIES = [
  'RESTAURANT',
  'MUSEUM',
  'EVENT',
  'PLACE',
  'WINE',
  'EXPERIENCE',
] as const;

/**
 * Generates `RagAnswerLlm.text` values, deliberately weighted to include
 * Italian accented letters and emoji so the suite exercises UTF-16 chunk
 * boundaries that split a multi-code-unit character.
 */
function ragAnswerTextArbitrary(): fc.Arbitrary<string> {
  const italianWords = ['città', 'perché', 'più', 'così', 'università', 'caffè', 'è', 'già'];
  const emoji = ['😀', '🍕', '🏛️', '🌊', '❤️'];

  return fc
    .array(
      fc.oneof(
        fc.constantFrom(...italianWords),
        fc.constantFrom(...emoji),
        fc.string({ maxLength: 8 }),
      ),
      {
        minLength: 1,
        maxLength: 6,
      },
    )
    .map((parts) => parts.join(' '));
}

/** Generates a valid `RagAnswerLlm`-shaped object with small, bounded field sizes. */
function ragAnswerLlmArbitrary(): fc.Arbitrary<RagAnswerLlm> {
  const shortString = fc.string({ maxLength: 10 });
  // Every url-bearing field is schema-restricted to https URLs (see
  // `rag-answer-stream.assembler.ts`'s field re-validation); generating
  // arbitrary strings there would make the assembler legitimately drop
  // fields, breaking this property test's "every field is emitted exactly
  // once" invariant for reasons unrelated to what it's testing.
  const httpsUrl = fc.webUrl({ validSchemes: ['https'] });

  return fc.record({
    text: ragAnswerTextArbitrary(),
    images: fc.array(fc.record({ url: httpsUrl, alt: shortString }), { maxLength: 3 }),
    links: fc.array(fc.record({ text: shortString, url: httpsUrl }), { maxLength: 3 }),
    map_links: fc.array(
      fc.record({ place_name: shortString, address: shortString, maps_url: httpsUrl }),
      {
        maxLength: 3,
      },
    ),
    tables: fc.array(
      fc.record({
        title: shortString,
        headers: fc.array(shortString, { maxLength: 3 }),
        rows: fc.array(fc.array(shortString, { maxLength: 3 }), { maxLength: 3 }),
      }),
      { maxLength: 2 },
    ),
    sources: fc.array(fc.record({ title: shortString, url: httpsUrl }), { maxLength: 3 }),
    item_categories: fc.array(
      fc.record({ name: shortString, category: fc.constantFrom(...SAVED_ITEM_CATEGORIES) }),
      { maxLength: 3 },
    ),
  });
}

function textEventsOf(events: AssemblerEvent[]): string[] {
  return events
    .filter((event): event is Extract<AssemblerEvent, { kind: 'text' }> => event.kind === 'text')
    .map((event) => event.text);
}

function fieldEventsOf(
  events: AssemblerEvent[],
): Array<Extract<AssemblerEvent, { kind: 'field' }>> {
  return events.filter(
    (event): event is Extract<AssemblerEvent, { kind: 'field' }> => event.kind === 'field',
  );
}

describe('RagAnswerStreamAssembler', () => {
  it('emits strictly-growing text prefixes', () => {
    const assembler = new RagAnswerStreamAssembler();
    const events = [
      ...assembler.push('{"text":"Ciao'),
      ...assembler.push(' mondo"'),
      ...assembler.push(',"images":[]'),
    ];

    expect(textEventsOf(events)).toEqual(['Ciao', 'Ciao mondo']);
  });

  it('emits each array field exactly once, in field order, once its key closes', () => {
    const assembler = new RagAnswerStreamAssembler();
    const full = JSON.stringify({
      text: 'hi',
      images: [{ url: 'https://example.com/image.png', alt: 'a' }],
      links: [],
      map_links: [],
      tables: [],
      sources: [],
      item_categories: [],
    });

    const events = fieldEventsOf(assembler.push(full));

    expect(events.map((event) => event.field)).toEqual([
      'images',
      'links',
      'map_links',
      'tables',
      'sources',
      'item_categories',
    ]);
    expect(events[0].value).toEqual([{ url: 'https://example.com/image.png', alt: 'a' }]);
  });

  it('handles a chunk boundary landing inside an accented Italian word', () => {
    const full = '{"text":"città"}';
    const splitPoint = full.indexOf('tà') + 1;
    const assembler = new RagAnswerStreamAssembler();

    const events = [
      ...assembler.push(full.slice(0, splitPoint)),
      ...assembler.push(full.slice(splitPoint)),
    ];

    expect(textEventsOf(events).at(-1)).toBe('città');
  });

  it('handles a chunk boundary splitting an emoji surrogate pair', () => {
    const full = '{"text":"ciao 😀"}';
    const emojiIndex = full.indexOf('😀');
    const assembler = new RagAnswerStreamAssembler();

    const events = [
      ...assembler.push(full.slice(0, emojiIndex + 1)),
      ...assembler.push(full.slice(emojiIndex + 1)),
    ];

    expect(textEventsOf(events).at(-1)).toBe('ciao 😀');
  });

  it('drops a closed field update whose value fails its own sub-schema (disallowed URL scheme)', () => {
    const full = JSON.stringify({
      text: 'hi',
      images: [{ url: 'javascript:alert(1)', alt: 'a' }],
      links: [],
      map_links: [],
      tables: [],
      sources: [],
      item_categories: [],
    });
    const assembler = new RagAnswerStreamAssembler();

    const events = fieldEventsOf(assembler.push(full));

    expect(events.map((event) => event.field)).toEqual([
      'links',
      'map_links',
      'tables',
      'sources',
      'item_categories',
    ]);
  });

  it('throws once a field boundary is found but its value fails to parse', () => {
    const malformed =
      '{"text":"hi","images":{oops},"links":[],"map_links":[],"tables":[],"sources":[],"item_categories":[]}';
    const assembler = new RagAnswerStreamAssembler();

    expect(() => assembler.push(malformed)).toThrow(RagAnswerFieldAssemblyError);
  });

  it('property: text events are strictly-growing prefixes ending at the full text, and every field is emitted exactly once in order', () => {
    fc.assert(
      fc.property(ragAnswerLlmArbitrary(), fc.array(fc.nat({ max: 40 })), (value, splitPoints) => {
        const full = JSON.stringify(value);
        const assembler = new RagAnswerStreamAssembler();
        const allEvents = splitAt(full, splitPoints).flatMap((chunk) => assembler.push(chunk));

        const texts = textEventsOf(allEvents);
        for (let i = 1; i < texts.length; i++) {
          expect(texts[i].startsWith(texts[i - 1])).toBe(true);
        }
        if (texts.length) {
          expect(texts.at(-1)).toBe(value.text);
        }

        const fields = fieldEventsOf(allEvents).map((event) => event.field);
        expect(fields).toEqual([
          'images',
          'links',
          'map_links',
          'tables',
          'sources',
          'item_categories',
        ]);
      }),
    );
  });
});
