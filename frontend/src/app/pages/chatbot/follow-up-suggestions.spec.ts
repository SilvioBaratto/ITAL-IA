import { ExploreCategory } from '../../models/explore.model';
import { followUpSuggestions } from './follow-up-suggestions';

const category = (id: string, ...fullPrompts: string[]): ExploreCategory => ({
  id,
  label: id,
  prompts: fullPrompts.map((fullPrompt) => ({ text: fullPrompt, fullPrompt })),
});

const WINE = category(
  'wine',
  'Quali vini bianchi assaggiare nel Collio?',
  'Dove degustare vini nelle cantine?',
  'Come si produce la Ribolla?',
  'Quali cantine visitare a Cormòns?',
  'Che cosa abbinare al Friulano?',
);
const SEA = category('sea', 'Quali spiagge vedere a Grado?', 'Come arrivare a Lignano?');

const firstChoice = () => 0;
const lastChoice = () => 0.999;
const promptsOf = ({ prompts }: ExploreCategory) => prompts.map((prompt) => prompt.fullPrompt);

describe('followUpSuggestions', () => {
  it('suggests nothing without prompts to choose from', () => {
    expect(followUpSuggestions('Quali vini bianchi?', [])).toEqual([]);
  });

  it('draws three prompts from the category the question is about', () => {
    const question = 'Vorrei assaggiare vini bianchi';

    const suggestions = followUpSuggestions(question, [WINE, SEA], lastChoice);

    expect(suggestions).toHaveLength(3);
    expect(new Set(suggestions).size).toBe(3);
    expect(promptsOf(WINE)).toEqual(expect.arrayContaining(suggestions));
  });

  it('never suggests the question that was just asked, however it is capitalised', () => {
    const question = 'quali vini bianchi assaggiare nel collio?';

    const suggestions = followUpSuggestions(question, [WINE], lastChoice);

    expect(suggestions).not.toContain(WINE.prompts[0].fullPrompt);
  });

  it.each([
    ['the first', firstChoice, SEA],
    ['the last', lastChoice, WINE],
  ])('picks %s category at random when only one word matches', (_, random, expected) => {
    const suggestions = followUpSuggestions('Parlami delle spiagge', [SEA, WINE], random);

    expect(promptsOf(expected)).toEqual(expect.arrayContaining(suggestions));
  });

  it('does not count short words or common Italian ones as a match', () => {
    const common = category('common', 'Come sono quelli che vedo nel blu?');

    const suggestions = followUpSuggestions('come sono nel che', [common, WINE], lastChoice);

    expect(promptsOf(WINE)).toEqual(expect.arrayContaining(suggestions));
  });

  it('matches a word however it is punctuated', () => {
    const suggestions = followUpSuggestions('A Grado, le spiagge?', [SEA, WINE], lastChoice);

    expect(promptsOf(SEA)).toEqual(expect.arrayContaining(suggestions));
  });

  it('does not count what an apostrophe leaves of an article as a match', () => {
    const elided = category('elided', "Dell'anno e dell'estate?");

    const suggestions = followUpSuggestions("dell'anno dell'altro", [elided, WINE], lastChoice);

    expect(promptsOf(WINE)).toEqual(expect.arrayContaining(suggestions));
  });
});
