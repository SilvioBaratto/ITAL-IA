const HALF_PAIR_AT_END = /[\uD800-\uDBFF]$/;

/**
 * Shortens text to what a server field takes.
 *
 * @param text - the text to shorten
 * @param limit - the most UTF-16 code units to keep
 * @returns the text itself when it fits, otherwise its start, one unit shorter than the limit where
 *   the cut would otherwise leave half a character
 */
export function cutToLength(text: string, limit: number): string {
  if (text.length <= limit) return text;
  return text.slice(0, limit).replace(HALF_PAIR_AT_END, '');
}
