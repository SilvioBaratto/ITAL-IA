import { RagAnswerLlmSchema } from './rag-answer.schema';

describe('RagAnswerLlmSchema', () => {
  it('keeps text as the first schema key', () => {
    expect(Object.keys(RagAnswerLlmSchema.shape)[0]).toBe('text');
  });

  it('rejects an item_categories.category outside the 6 known values', () => {
    const result = RagAnswerLlmSchema.safeParse({
      text: 't',
      images: [],
      links: [],
      map_links: [],
      tables: [],
      sources: [],
      item_categories: [{ name: 'x', category: 'NOT_REAL' }],
    });
    expect(result.success).toBe(false);
  });
});
