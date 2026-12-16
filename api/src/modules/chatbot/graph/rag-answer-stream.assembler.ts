import { Logger } from '@nestjs/common';
import { parsePartialJson } from '@langchain/core/output_parsers';
import { RagAnswerLlmSchema, type RagAnswerLlm } from './schemas/rag-answer.schema';

/**
 * Field order mirrors `RagAnswerLlmSchema`'s declaration order. The
 * assembler relies on this exact order to find, for every field but the
 * last, the next field's JSON key as the closing boundary of its value.
 */
const FIELD_ORDER: Array<keyof RagAnswerLlm> = [
  'text',
  'images',
  'links',
  'map_links',
  'tables',
  'sources',
  'item_categories',
];

/** Sentinel distinguishing "field not closed yet" from any valid JSON value, including falsy ones. */
const NOT_CLOSED: unique symbol = Symbol('rag-answer-field-not-closed');

/** Sentinel for a closed field whose value failed schema validation and must not reach the client. */
const SKIP_FIELD: unique symbol = Symbol('rag-answer-field-skip');

/**
 * Reports whether a buffer ends mid-way through a JSON string escape
 * sequence (a lone trailing backslash, or a `\uXXXX` short of its 4 hex
 * digits). The character such a sequence resolves to is undecidable until
 * the rest of the escape arrives in a later chunk.
 */
function hasDanglingTrailingEscape(buffer: string): boolean {
  const trailingBackslashRun = buffer.length - buffer.replace(/\\+$/, '').length;
  if (trailingBackslashRun % 2 === 1) {
    return true;
  }
  if (trailingBackslashRun > 0) {
    return false;
  }
  return /\\u[0-9a-fA-F]{0,3}$/.test(buffer);
}

export type AssemblerEvent =
  { kind: 'text'; text: string } | { kind: 'field'; field: keyof RagAnswerLlm; value: unknown };

/**
 * Thrown when a field's closing boundary (the next field's key) has been
 * found in the buffer, but the slice between the two keys fails to parse.
 * Per the class's own closure invariant, finding that boundary means the
 * LLM already finished writing this field's value, so this signals
 * malformed model output rather than a value still mid-stream.
 */
export class RagAnswerFieldAssemblyError extends Error {
  constructor(
    readonly field: keyof RagAnswerLlm,
    cause: unknown,
  ) {
    super(`Failed to parse field "${field}" after its closing boundary was found`, { cause });
    this.name = 'RagAnswerFieldAssemblyError';
  }
}

/**
 * Incrementally reconstructs a `RagAnswerLlm` object from the raw,
 * still-growing JSON text streamed token-by-token from the LLM.
 *
 * Two extraction strategies run side by side because the fields need
 * different guarantees: `text` must surface growing prefixes while its
 * JSON string is still open, so it is read with a partial-JSON parser on
 * every call; every other field is only ever useful once its value is
 * complete, so it is read once, by locating the next field's key as the
 * closing boundary (or, for the last field, by a full `JSON.parse`).
 */
export class RagAnswerStreamAssembler {
  private readonly logger = new Logger(RagAnswerStreamAssembler.name);
  private buffer = '';
  private lastEmittedText = '';
  /** Index into `FIELD_ORDER` of the next field (after `text`) still to emit. */
  private nextFieldIndex = 1;

  /**
   * Feeds one raw text delta into the assembler and reports what became
   * newly visible as a result.
   *
   * @param rawChunkText - The next fragment of the streamed JSON text,
   *   appended to the internally buffered text accumulated so far. Callers
   *   must call this once per delta, in arrival order, on one instance.
   * @returns The events this call newly produced: at most one `text` event
   *   carrying the longest parseable prefix of the `text` field seen so
   *   far, followed by one `field` event for every field whose value newly
   *   closed *and* passed its own schema validation, in schema order. A
   *   field that fails validation produces no event at all — it's dropped,
   *   not substituted — and fires at most once per instance.
   */
  push(rawChunkText: string): AssemblerEvent[] {
    this.buffer += rawChunkText;

    const events: AssemblerEvent[] = [];
    const textEvent = this.extractTextEvent();
    if (textEvent) {
      events.push(textEvent);
    }
    events.push(...this.extractClosedFieldEvents());
    return events;
  }

  private extractTextEvent(): AssemblerEvent | null {
    if (hasDanglingTrailingEscape(this.buffer)) {
      // `parsePartialJson` resolves a split escape (e.g. a trailing lone
      // backslash before `\"` arrives in the next delta) by guessing a
      // character for it, but that guess is not a stable prefix of the
      // eventual resolved character (a bare `\` is not a prefix of `"`).
      // Wait for the escape to complete rather than risk emitting one.
      return null;
    }

    const partial = parsePartialJson(this.buffer) as Partial<RagAnswerLlm> | null;
    const candidate = partial?.text;
    if (typeof candidate !== 'string') {
      return null;
    }
    // Growth-only guard: a partial re-parse of the whole buffer must never
    // surface a value that shrinks or diverges from what was already sent.
    if (
      candidate.length <= this.lastEmittedText.length ||
      !candidate.startsWith(this.lastEmittedText)
    ) {
      return null;
    }

    this.lastEmittedText = candidate;
    return { kind: 'text', text: candidate };
  }

  private extractClosedFieldEvents(): AssemblerEvent[] {
    const events: AssemblerEvent[] = [];

    while (this.nextFieldIndex < FIELD_ORDER.length) {
      const field = FIELD_ORDER[this.nextFieldIndex];
      const isLastField = this.nextFieldIndex === FIELD_ORDER.length - 1;

      const value = isLastField
        ? this.tryCloseViaFullParse(field)
        : this.tryCloseViaNextKeyBoundary(field, FIELD_ORDER[this.nextFieldIndex + 1]);

      if (value === NOT_CLOSED) {
        break;
      }

      const validated = this.validateField(field, value);
      if (validated !== SKIP_FIELD) {
        events.push({ kind: 'field', field, value: validated });
      }
      this.nextFieldIndex += 1;
    }

    return events;
  }

  /**
   * Re-validates a just-closed field against its own schema shape before it
   * is allowed into an SSE chunk. `withStructuredOutput`'s streaming path
   * never runs `RagAnswerLlmSchema` as a runtime validator (see
   * `generate.node.ts`'s own end-of-turn re-validation for why), so without
   * this check a misbehaving model or gateway could get a disallowed value
   * — e.g. a `javascript:`-scheme URL in `links` — in front of the client
   * mid-stream, before that end-of-turn check ever runs. Skipping the
   * update (rather than substituting a placeholder) is safe here: the
   * eventual `complete` chunk carries the fully re-validated answer
   * regardless of what partial updates were sent along the way.
   */
  private validateField(field: keyof RagAnswerLlm, value: unknown): unknown {
    const result = RagAnswerLlmSchema.shape[field].safeParse(value);
    if (!result.success) {
      this.logger.warn(
        `Dropping streamed "${field}" update that failed schema validation: ${JSON.stringify(result.error.issues)}`,
      );
      return SKIP_FIELD;
    }
    return result.data;
  }

  /** Closure signal for the final field: the whole buffer is valid JSON. */
  private tryCloseViaFullParse(field: keyof RagAnswerLlm): unknown {
    try {
      const parsed = JSON.parse(this.buffer) as RagAnswerLlm;
      return parsed[field];
    } catch {
      return NOT_CLOSED;
    }
  }

  /**
   * Closure signal for every field but the last: the next field's JSON key
   * literal has appeared in the buffer, which can only happen once this
   * field's own value has been written out in full by the serializer.
   */
  private tryCloseViaNextKeyBoundary(
    field: keyof RagAnswerLlm,
    nextField: keyof RagAnswerLlm,
  ): unknown {
    const keyLiteral = `"${field}":`;
    const keyStart = this.buffer.indexOf(keyLiteral);
    if (keyStart === -1) {
      return NOT_CLOSED;
    }

    const valueStart = keyStart + keyLiteral.length;
    const nextKeyLiteral = `"${nextField}":`;
    const nextKeyStart = this.buffer.indexOf(nextKeyLiteral, valueStart);
    if (nextKeyStart === -1) {
      return NOT_CLOSED;
    }

    // The serializer inserts a trailing comma and no whitespace between
    // fields; trim both so the slice is valid JSON on its own.
    let valueEnd = nextKeyStart;
    while (valueEnd > valueStart && /[\s,]/.test(this.buffer[valueEnd - 1])) {
      valueEnd -= 1;
    }

    try {
      return JSON.parse(this.buffer.slice(valueStart, valueEnd));
    } catch (cause) {
      throw new RagAnswerFieldAssemblyError(field, cause);
    }
  }
}
