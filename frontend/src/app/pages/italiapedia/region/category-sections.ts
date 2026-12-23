import { PoiCategory, PoiStatItem, PointOfInterest } from '../../../models/poi.model';
import {
  CategoryPageState,
  CategoryViewMode,
  TUTTI_PREVIEW_SIZE,
} from '../../../services/italiapedia.service';
import { getCategoryBadgeConfig } from '../../../shared/utils/category-badge';

/** The filter that keeps every category. */
export const ALL_FILTER = 'ALL';

/** One category, or all of them. */
export type CategoryFilter = PoiCategory | typeof ALL_FILTER;

/** A category filter on offer. */
export interface CategoryChip {
  filter: CategoryFilter;
  label: string;
  /** `null` when it is not known. */
  count: number | null;
}

/** What the page shows of one category. */
export interface CategorySection {
  category: PoiCategory;
  label: string;
  /** All the places the category has, shown or not. */
  count: number;
  places: PointOfInterest[];
  /** How many places the latest page said there are to load. */
  total: number;
  loading: boolean;
  failed: boolean;
  /** Whether this is the whole category, loaded page by page, rather than a preview of it. */
  paged: boolean;
}

type PageStateOf = (category: PoiCategory, mode: CategoryViewMode) => CategoryPageState | undefined;

/** The places of every category together. */
export function totalPlaces(stats: PoiStatItem[]): number {
  return stats.reduce((total, { count }) => total + count, 0);
}

/**
 * The category filters on offer: all of them, then each one that has places.
 *
 * @param stats - the number of places per category
 * @param chosen - the filter in use, offered even when `stats` does not list it
 * @param totalUnknown - whether the sum of `stats` is not to be shown as the total
 */
export function categoryChips(
  stats: PoiStatItem[],
  chosen: CategoryFilter,
  totalUnknown: boolean,
): CategoryChip[] {
  const all: CategoryChip = {
    filter: ALL_FILTER,
    label: 'Tutti',
    count: totalUnknown ? null : totalPlaces(stats),
  };
  const counted = stats.map(({ category, count }) => chip(category, count));
  const missing = chosen !== ALL_FILTER && !stats.some(({ category }) => category === chosen);
  return [all, ...counted, ...(missing ? [chip(chosen, null)] : [])];
}

/**
 * The sections to show: a preview of each category under all of them, else the whole of the chosen
 * one. A page that has not been asked for yet counts as loading.
 *
 * @param stats - the number of places per category
 * @param chosen - the filter in use
 * @param stateOf - what has been loaded of a category
 */
export function categorySections(
  stats: PoiStatItem[],
  chosen: CategoryFilter,
  stateOf: PageStateOf,
): CategorySection[] {
  if (chosen === ALL_FILTER) {
    return stats.map(({ category, count }) => {
      const preview = section(category, count, stateOf(category, 'preview'), false);
      return { ...preview, places: preview.places.slice(0, TUTTI_PREVIEW_SIZE) };
    });
  }
  const state = stateOf(chosen, 'paginated');
  const counted = stats.find(({ category }) => category === chosen)?.count;
  return [section(chosen, counted ?? state?.total ?? 0, state, true)];
}

function chip(category: PoiCategory, count: number | null): CategoryChip {
  return { filter: category, label: getCategoryBadgeConfig(category).label, count };
}

function section(
  category: PoiCategory,
  count: number,
  state: CategoryPageState | undefined,
  paged: boolean,
): CategorySection {
  return {
    category,
    label: getCategoryBadgeConfig(category).label,
    count,
    paged,
    places: state?.items ?? [],
    total: state?.total ?? 0,
    loading: state?.loading ?? true,
    failed: state?.failed ?? false,
  };
}
