import { Comune } from '../../models/comune.model';

const DEFAULT_MATCH_LIMIT = 20;

/** How well a name matches what was typed: the higher, the better. */
const MATCH = { atStart: 3, atWordStart: 2, inside: 1, none: 0 } as const;

// The combining marks that decomposing a letter leaves after it.
const ACCENT_MARKS = /[\u0300-\u036f]/g;

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(ACCENT_MARKS, '');
}

function matchScore(query: string, name: string): number {
  const wanted = normalize(query);
  const candidate = normalize(name);
  if (!wanted) return MATCH.none;
  if (candidate.startsWith(wanted)) return MATCH.atStart;
  if (candidate.includes(` ${wanted}`)) return MATCH.atWordStart;
  if (candidate.includes(wanted)) return MATCH.inside;
  return MATCH.none;
}

const byName = (first: Comune, second: Comune) => first.name.localeCompare(second.name);

/**
 * Finds comuni by name, ignoring case and accents. A name that starts with the query comes before
 * one where a later word does, which comes before one that only contains it; equals go by name.
 *
 * @param comuni - the list to search, which is left as it is
 * @param query - what was typed; the spaces around it are ignored
 * @param limit - the most matches returned; it does not apply to an empty query
 * @returns the best matches first, or every comune by name when the query is empty
 */
export function searchComuni(
  comuni: Comune[],
  query: string,
  limit = DEFAULT_MATCH_LIMIT,
): Comune[] {
  const wanted = query.trim();
  // Uncapped, so that the whole list can be browsed without typing.
  if (!wanted) return [...comuni].sort(byName);

  return comuni
    .map((comune) => ({ comune, score: matchScore(wanted, comune.name) }))
    .filter(({ score }) => score > MATCH.none)
    .sort((first, second) => second.score - first.score || byName(first.comune, second.comune))
    .slice(0, limit)
    .map(({ comune }) => comune);
}
