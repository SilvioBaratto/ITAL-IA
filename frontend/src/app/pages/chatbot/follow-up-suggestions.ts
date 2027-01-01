import { ExploreCategory } from '../../models/explore.model';

const SUGGESTION_COUNT = 3;
const SIGNIFICANT_WORD_LENGTH = 4;
/** One shared word is too likely a coincidence to say what a question is about. */
const SHARED_WORDS_TO_MATCH = 2;
const COMMON_WORDS = new Set([
  'sono',
  'come',
  'cosa',
  'dove',
  'quali',
  'quale',
  'della',
  'delle',
  'dello',
  'degli',
  'nella',
  'nelle',
  'nello',
  'negli',
  'dalla',
  'dalle',
  'posso',
  'anche',
  'questo',
  'questa',
  'quello',
  'quella',
  'molto',
  'tutti',
  'tutto',
  'ogni',
  'alcuni',
  'altre',
  'altri',
  'fare',
  'essere',
  'avere',
  'loro',
  'nostro',
  'perché',
  'quando',
  'ancora',
  'proprio',
  'dopo',
  'prima',
  'senza',
  'circa',
  'oltre',
  'lungo',
  // What is left of an article or a demonstrative once its apostrophe is split off.
  'dell',
  'nell',
  'dall',
  'sull',
  'quell',
  'quest',
]);
// Everything but letters and digits, so that the question mark does not stay on the last word.
const WORD_BOUNDARY_PATTERN = /[^\p{L}\p{N}]+/u;

function significantWords(question: string): string[] {
  return question
    .split(WORD_BOUNDARY_PATTERN)
    .filter((word) => word.length >= SIGNIFICANT_WORD_LENGTH && !COMMON_WORDS.has(word));
}

function sharedWordCount(words: string[], prompt: string): number {
  const promptWords = prompt.toLowerCase().split(/\s+/);
  return words.filter((word) => promptWords.some((promptWord) => promptWord.includes(word))).length;
}

function closestCategory(words: string[], categories: ExploreCategory[]): ExploreCategory | null {
  let closest: ExploreCategory | null = null;
  let mostShared = SHARED_WORDS_TO_MATCH - 1;
  for (const category of categories) {
    for (const { fullPrompt } of category.prompts) {
      const shared = sharedWordCount(words, fullPrompt);
      if (shared <= mostShared) continue;
      mostShared = shared;
      closest = category;
    }
  }
  return closest;
}

// Fisher-Yates, which favours no order over another.
function shuffled<Item>(items: Item[], random: () => number): Item[] {
  const result = [...items];
  for (let last = result.length - 1; last > 0; last--) {
    const chosen = Math.floor(random() * (last + 1));
    [result[last], result[chosen]] = [result[chosen], result[last]];
  }
  return result;
}

/**
 * The questions to offer after an answer: from the category of prompts closest to the question, or
 * from one picked at random when none is close.
 *
 * @param question - what was just asked, which is never offered back
 * @param categories - the prompts of the region
 * @param random - a number from 0 up to 1, like `Math.random`
 * @returns up to three questions, none without categories
 */
export function followUpSuggestions(
  question: string,
  categories: ExploreCategory[],
  random: () => number = Math.random,
): string[] {
  if (!categories.length) return [];

  const asked = question.toLowerCase();
  const category =
    closestCategory(significantWords(asked), categories) ??
    categories[Math.floor(random() * categories.length)];
  const others = category.prompts
    .map((prompt) => prompt.fullPrompt)
    .filter((prompt) => prompt.toLowerCase() !== asked);
  return shuffled(others, random).slice(0, SUGGESTION_COUNT);
}
