import { PoiCategory } from '../../models/poi.model';

/** The theme colour a category's badge is tinted with. */
export type CategoryTone = 'primary' | 'tertiary' | 'success' | 'gold' | 'info' | 'warning';

export interface CategoryBadgeConfig {
  label: string;
  tone: CategoryTone;
  icon: string;
}

const CATEGORY_BADGE_CONFIG: Record<PoiCategory, CategoryBadgeConfig> = {
  RESTAURANT:      { label: 'Ristorante',      tone: 'primary',    icon: 'LucideUtensils' },
  BAR:             { label: 'Bar',             tone: 'primary',    icon: 'LucideCoffee' },
  MUSEUM:          { label: 'Museo',           tone: 'tertiary',   icon: 'LucideLandmark' },
  CHURCH:          { label: 'Chiesa',          tone: 'tertiary',   icon: 'LucideChurch' },
  LANDMARK:        { label: 'Monumento',       tone: 'tertiary',   icon: 'LucideMapPin' },
  PARK:            { label: 'Parco',           tone: 'success',    icon: 'LucideTreePine' },
  NEIGHBORHOOD:    { label: 'Quartiere',       tone: 'success',    icon: 'LucideMap' },
  VENUE:           { label: 'Locale',          tone: 'success',    icon: 'LucideBuilding2' },
  ROOFTOP:         { label: 'Rooftop',         tone: 'gold',       icon: 'LucideSunrise' },
  EVENT_VENUE:     { label: 'Sala eventi',     tone: 'gold',       icon: 'LucideCalendar' },
  WINERY:          { label: 'Cantina',         tone: 'info',       icon: 'LucideWine' },
  MARKET:          { label: 'Mercato',         tone: 'warning',    icon: 'LucideShoppingBag' },
  EXPERIENCE_SITE: { label: 'Esperienza',      tone: 'warning',    icon: 'LucideStar' },
  SAGRA:           { label: 'Sagra',           tone: 'gold',       icon: 'LucidePartyPopper' },
  BEACH:           { label: 'Spiaggia',        tone: 'info',       icon: 'LucideWaves' },
  AGRITURISMO:     { label: 'Agriturismo',     tone: 'success',    icon: 'LucideWheat' },
  FESTIVAL:        { label: 'Festa',           tone: 'gold',       icon: 'LucideSparkles' },
  DANCE:           { label: 'Discoteca',       tone: 'tertiary',   icon: 'LucideMusic' },
  STREET_FOOD:     { label: 'Street Food',     tone: 'warning',    icon: 'LucideFlame' },
  PUB:             { label: 'Pub',             tone: 'tertiary',   icon: 'LucideBeer' },
};

/** How a category is named and tinted wherever its places are labelled. */
export function getCategoryBadgeConfig(category: PoiCategory): CategoryBadgeConfig {
  return CATEGORY_BADGE_CONFIG[category];
}

/** Whether a string, such as one taken from the address bar, names a category. */
export function isPoiCategory(value: string): value is PoiCategory {
  return Object.hasOwn(CATEGORY_BADGE_CONFIG, value);
}
