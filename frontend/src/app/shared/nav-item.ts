import type { LucideIconData } from '@lucide/angular';

import { icons } from './icons';

export type NavIcon = LucideIconData;

/** One of the app's main destinations, offered by every form of the navigation. */
export interface NavItem {
  route: string;
  /** Only the chat at `/` needs it: every other route starts with its path. */
  exact: boolean;
  icon: NavIcon;
  label: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { route: '/', exact: true, icon: icons.messageCircle, label: 'Chat' },
  { route: '/italiapedia', exact: false, icon: icons.bookOpen, label: 'Italiapedia' },
  { route: '/saved', exact: false, icon: icons.bookmark, label: 'Salvati' },
];
