import { QueryClassificationSchema } from './query-classification.schema';

describe('QueryClassificationSchema', () => {
  it('accepts an empty categories array and a null comune', () => {
    expect(
      QueryClassificationSchema.safeParse({ categories: [], comune: null }).success,
    ).toBe(true);
  });

  it('rejects a category value not in Prisma PoiCategory', () => {
    expect(
      QueryClassificationSchema.safeParse({ categories: ['NOT_REAL'], comune: null }).success,
    ).toBe(false);
  });
});
