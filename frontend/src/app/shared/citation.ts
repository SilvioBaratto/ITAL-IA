const NOT_AN_ID_CHARACTER = /[^\w-]/g;

/** The class by which a press on a citation is recognised. */
export const CITATION_CLASS = 'citation-link';

/** The attribute of a citation that holds its key. */
export const CITATION_ATTRIBUTE = 'data-citation';

/**
 * @param messageId - the answer; characters that an id cannot hold are left out, so that the key is
 *   safe inside markup
 * @param source - the number of the source, counting from 1
 * @returns what ties a citation to its source
 */
export function citationKey(messageId: string, source: number | string): string {
  return `${messageId.replace(NOT_AN_ID_CHARACTER, '')}-${source}`;
}

/**
 * @param citation - the key of a citation
 * @returns the id of the source that it points to
 */
export function sourceAnchorId(citation: string): string {
  return `source-${citation}`;
}
