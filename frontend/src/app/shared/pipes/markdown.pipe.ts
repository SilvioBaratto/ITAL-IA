import { inject, Pipe, PipeTransform, SecurityContext } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { marked } from 'marked';

import { CITATION_ATTRIBUTE, CITATION_CLASS, citationKey } from '../citation';

const CITATION_PATTERN = /\[(\d+)\]/g;
// The sanitiser writes `<` and `>` as they are only around tags: inside text and attribute values
// they become entities, so splitting here can never cut an attribute in two.
const TAG_PATTERN = /(<[^>]*>)/;
// A marker inside code is quoted text, and a button inside a link could not be pressed on its own.
const VERBATIM_TAG_PATTERN = /^<(\/?)(?:a|code|pre)\b/;
// marked ends a fenced block with a newline, which shows as an empty last line.
const CODE_BLOCK_END_PATTERN = /\n(?=<\/code><\/pre>)/g;
// The sanitiser keeps classes, and the app's styles are global: the overlay's alone would let an
// answer lay a link over the whole window. It keeps `background` too, whose picture loads unasked.
// A quote in text becomes an entity, so this only matches inside tags.
const UNWANTED_ATTRIBUTE_PATTERN = / (?:class|background)="[^"]*"/g;
// These load as soon as they are shown, which would let a poisoned answer tell another site what it
// knows. An answer's pictures come in a field of their own.
const SELF_LOADING_TAG_PATTERN = /<\/?(?:img|audio|video|picture|source|track)\b[^>]*>/g;
const HEADING_TAG_PATTERN = /<(\/?)h([1-6])\b/g;
const LOWEST_HEADING_LEVEL = 6;
// Put before a link's own attributes: of two of a kind, the browser keeps the first.
const NEW_TAB_LINK_START = '<a target="_blank" rel="noopener noreferrer" ';

function citationButton(messageId: string, source: string): string {
  const citation = `${CITATION_ATTRIBUTE}="${citationKey(messageId, source)}"`;
  return (
    `<sup class="citation-ref"><button type="button" ${citation} class="${CITATION_CLASS}" ` +
    `aria-label="Fonte ${source}">[${source}]</button></sup>`
  );
}

function verbatimDepthChange(tag: string): number {
  const verbatim = VERBATIM_TAG_PATTERN.exec(tag);
  if (!verbatim) return 0;
  return verbatim[1] ? -1 : 1;
}

function addCitations(sanitised: string, messageId: string): string {
  let verbatimDepth = 0;
  const parts = sanitised.split(TAG_PATTERN).map((part, index) => {
    // Splitting on a captured group puts the tags at the odd positions.
    if (index % 2 === 1) {
      verbatimDepth += verbatimDepthChange(part);
      return part;
    }
    if (verbatimDepth > 0) return part;
    return part.replace(CITATION_PATTERN, (_, source: string) => citationButton(messageId, source));
  });
  return parts.join('');
}

// The page has its own first heading, so an answer's headings start below it.
function demoteHeadings(sanitised: string): string {
  return sanitised.replace(
    HEADING_TAG_PATTERN,
    (_, slash: string, level: string) =>
      `<${slash}h${Math.min(Number(level) + 1, LOWEST_HEADING_LEVEL)}`,
  );
}

function wrapTables(sanitised: string): string {
  return sanitised
    .replaceAll('<table', '<div class="table-scroll"><table')
    .replaceAll('</table>', '</table></div>');
}

/**
 * Renders the markdown of a model's answer. The answer is untrusted: whatever HTML it holds or
 * turns into is sanitised and loses its classes and whatever would load by itself, pictures and
 * media included. Its links open in a new tab, its headings go one level down, and `[N]` markers in
 * its text become citation buttons.
 */
@Pipe({ name: 'markdown' })
export class MarkdownPipe implements PipeTransform {
  private readonly sanitizer = inject(DomSanitizer);

  /**
   * @param value - the markdown; nothing gives an empty string
   * @param messageId - tells the citations of one answer from those of another; characters that an
   *   id cannot hold are left out
   */
  transform(value: string | null | undefined, messageId = ''): SafeHtml {
    if (!value) return '';
    const parsed = marked.parse(value, { async: false }).replace(CODE_BLOCK_END_PATTERN, '');
    const sanitised = (this.sanitizer.sanitize(SecurityContext.HTML, parsed) ?? '')
      .replace(UNWANTED_ATTRIBUTE_PATTERN, '')
      .replace(SELF_LOADING_TAG_PATTERN, '');
    // Only fixed markup of our own may be added from here on: nothing sanitises it again.
    const rearranged = demoteHeadings(sanitised).replaceAll('<a ', NEW_TAB_LINK_START);
    const html = wrapTables(addCitations(rearranged, messageId));
    return this.sanitizer.bypassSecurityTrustHtml(html);
  }
}
