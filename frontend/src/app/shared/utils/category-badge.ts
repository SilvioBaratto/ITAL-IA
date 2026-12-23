import { PoiCategory } from '../../models/poi.model';

/** The theme colour a category's badge is tinted with. */
export type CategoryTone = 'primary' | 'tertiary' | 'success' | 'gold' | 'info' | 'warning';

/** How one category of place is shown in a badge. */
export interface CategoryBadgeConfig {
  /** The category's name as the user reads it. */
  label: string;
  tone: CategoryTone;
}

const CATEGORY_BADGE_CONFIG: Record<PoiCategory, CategoryBadgeConfig> = {
  RESTAURANT:      { label: 'Ristorante',      tone: 'primary' },
  BAR:             { label: 'Bar',             tone: 'primary' },
  MUSEUM:          { label: 'Museo',           tone: 'tertiary' },
  CHURCH:          { label: 'Chiesa',          tone: 'tertiary' },
  LANDMARK:        { label: 'Monumento',       tone: 'tertiary' },
  PARK:            { label: 'Parco',           tone: 'success' },
  NEIGHBORHOOD:    { label: 'Quartiere',       tone: 'success' },
  VENUE:           { label: 'Locale',          tone: 'success' },
  ROOFTOP:         { label: 'Rooftop',         tone: 'gold' },
  EVENT_VENUE:     { label: 'Sala eventi',     tone: 'gold' },
  WINERY:          { label: 'Cantina',         tone: 'info' },
  MARKET:          { label: 'Mercato',         tone: 'warning' },
  EXPERIENCE_SITE: { label: 'Esperienza',      tone: 'warning' },
  SAGRA:           { label: 'Sagra',           tone: 'gold' },
  BEACH:           { label: 'Spiaggia',        tone: 'info' },
  AGRITURISMO:     { label: 'Agriturismo',     tone: 'success' },
  FESTIVAL:        { label: 'Festa',           tone: 'gold' },
  DANCE:           { label: 'Discoteca',       tone: 'tertiary' },
  STREET_FOOD:     { label: 'Street Food',     tone: 'warning' },
  PUB:             { label: 'Pub',             tone: 'tertiary' },
};

/** How a category is named and tinted wherever its places are labelled. */
export function getCategoryBadgeConfig(category: PoiCategory): CategoryBadgeConfig {
  return CATEGORY_BADGE_CONFIG[category];
}

/** Whether a string, such as one taken from the address bar, names a category. */
export function isPoiCategory(value: string): value is PoiCategory {
  return Object.hasOwn(CATEGORY_BADGE_CONFIG, value);
}
