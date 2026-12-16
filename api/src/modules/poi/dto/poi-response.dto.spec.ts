import { RelatedPoiItemSchema } from './poi-response.dto';

describe('RelatedPoiItemSchema', () => {
  it('keeps the comune field that PoiService.findRelated always returns', () => {
    // Regression guard: a schema missing a field the service actually
    // returns gets it silently stripped by response serialization.
    const relatedPoi = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Osteria',
      category: 'RESTAURANT',
      imageUrl: null,
      address: 'Via Roma',
      comune: {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Trieste',
        province: 'TS',
        regionId: 'friuli-venezia-giulia',
      },
    };

    const parsed = RelatedPoiItemSchema.parse(relatedPoi);

    expect(parsed.comune).toEqual(relatedPoi.comune);
  });
});
