import type { RichChatResponse } from '../../src/app/models/chat.model';
import type { Comune } from '../../src/app/models/comune.model';
import type { PoiCategory, PointOfInterest } from '../../src/app/models/poi.model';
import type { RegionGroup } from '../../src/app/models/region.model';
import type { SavedItem } from '../../src/app/models/saved-item.model';

const FRIULI_ID = 'friuli-venezia-giulia';
const FRIULI_IMAGE = `/assets/regions/${FRIULI_ID}.webp`;
const CREATED_AT = '2026-01-15T10:00:00Z';

/** The account the fake session is signed in with. */
export const FAKE_USER = {
  id: 'e2e-user',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'e2e@example.com',
  user_metadata: { full_name: 'Utente Prova' },
  app_metadata: { provider: 'google', providers: ['google'] },
  created_at: CREATED_AT,
};

const REGION_NAMES: Record<RegionGroup, [id: string, name: string][]> = {
  nord: [
    ['piemonte', 'Piemonte'],
    ['valle-d-aosta', "Valle d'Aosta"],
    ['lombardia', 'Lombardia'],
    ['trentino-alto-adige', 'Trentino-Alto Adige'],
    ['veneto', 'Veneto'],
    [FRIULI_ID, 'Friuli Venezia Giulia'],
    ['liguria', 'Liguria'],
    ['emilia-romagna', 'Emilia-Romagna'],
  ],
  centro: [
    ['toscana', 'Toscana'],
    ['umbria', 'Umbria'],
    ['marche', 'Marche'],
    ['lazio', 'Lazio'],
    ['abruzzo', 'Abruzzo'],
    ['molise', 'Molise'],
  ],
  sud: [
    ['campania', 'Campania'],
    ['puglia', 'Puglia'],
    ['basilicata', 'Basilicata'],
    ['calabria', 'Calabria'],
  ],
  isole: [
    ['sicilia', 'Sicilia'],
    ['sardegna', 'Sardegna'],
  ],
};

/** All 20 regions as the API sends them; only Friuli Venezia Giulia has content. */
export const REGIONS = Object.entries(REGION_NAMES).flatMap(([group, regions]) =>
  regions.map(([id, name]) => ({
    id,
    name,
    group: group.toUpperCase(),
    hasKB: id === FRIULI_ID,
  })),
);

const comune = (
  id: string,
  name: string,
  province: string,
  latitude: number,
  longitude: number,
): Comune => ({ id, name, province, regionId: FRIULI_ID, latitude, longitude });

const TRIESTE = comune('comune-trieste', 'Trieste', 'TS', 45.6495, 13.7768);
const UDINE = comune('comune-udine', 'Udine', 'UD', 46.0711, 13.2346);
// Deliberately over 40 characters, to show how each screen wraps or truncates it.
const LONG_NAMED = comune(
  'comune-long',
  'San Giovanni al Natisone e Manzano di Sopra',
  'UD',
  45.9772,
  13.4035,
);

/** The comuni of Friuli Venezia Giulia; the first is also the nearest one to any position. */
export const COMUNI = [TRIESTE, UDINE, LONG_NAMED];

const poi = (
  id: string,
  name: string,
  category: PoiCategory,
  location: Comune,
  extra: Partial<PointOfInterest> = {},
): PointOfInterest => ({
  id,
  name,
  category,
  comuneId: location.id,
  comune: {
    id: location.id,
    name: location.name,
    province: location.province,
    regionId: location.regionId,
  },
  address: `Via Roma 1, ${location.name}`,
  websiteUrl: null,
  mapsUrl: `https://maps.example.com/${id}`,
  imageUrl: null,
  description: `${name} è una tappa amata per la cucina, la storia e il paesaggio del Friuli.`,
  createdAt: CREATED_AT,
  updatedAt: CREATED_AT,
  ...extra,
});

/** The first page of places; the first one has every optional field a detail page shows. */
export const POIS: PointOfInterest[] = [
  poi('poi-1', 'Trattoria al Faro', 'RESTAURANT', TRIESTE, {
    websiteUrl: 'https://example.com/trattoria-al-faro',
    imageUrl: FRIULI_IMAGE,
  }),
  poi('poi-2', 'Osteria della Vecchia Filanda', 'RESTAURANT', LONG_NAMED),
  poi('poi-3', 'Frasca Da Toni', 'RESTAURANT', UDINE),
  poi('poi-4', 'Castello di Miramare', 'MUSEUM', TRIESTE),
  poi('poi-5', 'Museo del Duomo', 'MUSEUM', UDINE),
  poi('poi-6', 'Cantina Borgo Conventi', 'WINERY', LONG_NAMED),
  poi('poi-7', 'Tenuta Villanova', 'WINERY', UDINE),
  poi('poi-8', 'Parco di San Giovanni', 'PARK', TRIESTE),
];

const EXTRA_RESTAURANT_COUNT = 6;

/** Every place the fake API knows: more than one page, so paging can be exercised. */
export const POI_CATALOGUE: PointOfInterest[] = [
  ...POIS,
  ...Array.from({ length: EXTRA_RESTAURANT_COUNT }, (_, index) =>
    poi(`poi-extra-${index + 1}`, `Osteria del Borgo ${index + 1}`, 'RESTAURANT', UDINE),
  ),
];

/** The signed-in user's saved places, none of which is in the catalogue. */
export const SAVED_ITEMS: SavedItem[] = [
  {
    id: 'saved-1',
    userId: FAKE_USER.id,
    name: 'Antica Osteria del Collio',
    category: 'RESTAURANT',
    region: FRIULI_ID,
    description: 'Cucina friulana di tradizione tra le vigne, con frico e gnocchi di susine.',
    address: 'Via Cormòns 12, Gorizia',
    mapsUrl: 'https://maps.example.com/antica-osteria',
    website: 'https://example.com/antica-osteria',
    imageUrl: FRIULI_IMAGE,
    savedAt: '2026-03-02T18:30:00Z',
  },
  {
    id: 'saved-2',
    userId: FAKE_USER.id,
    name: 'Museo Revoltella',
    category: 'MUSEUM',
    region: FRIULI_ID,
    description: 'Galleria di arte moderna in un palazzo ottocentesco nel centro di Trieste.',
    address: 'Via Armando Diaz 27, Trieste',
    mapsUrl: 'https://maps.example.com/museo-revoltella',
    website: null,
    imageUrl: null,
    savedAt: '2026-04-10T09:15:00Z',
  },
];

/** The reply to every question, with one of each kind of rich content. */
export const CHAT_ANSWER: RichChatResponse = {
  text: 'Il Friuli offre vini bianchi eccellenti [1].',
  sources: [{ title: 'Guida ai vini del Collio', url: 'https://example.com/vini-del-collio' }],
  tables: [
    {
      title: 'Vini',
      headers: ['Vino', 'Zona'],
      rows: [
        ['Friulano', 'Collio'],
        ['Ribolla Gialla', 'Colli Orientali'],
      ],
    },
  ],
  images: [{ url: FRIULI_IMAGE, alt: 'Vigneti del Friuli' }],
  links: [{ text: 'Strada del Vino', url: 'https://example.com/strada-del-vino' }],
  map_links: [
    {
      place_name: 'Enoteca di Cormòns',
      address: 'Piazza XXIV Maggio 21, Cormòns',
      maps_url: 'https://maps.example.com/enoteca-cormons',
    },
  ],
  item_categories: [],
};
