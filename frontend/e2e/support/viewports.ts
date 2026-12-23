// The window sizes the specs set: one width for each class of window the app lays out for, and the
// widths at which one class gives way to the next.

/** The narrowest phone the app is laid out for. */
export const SMALL_PHONE_WIDTH = 360;
export const PHONE_WIDTH = 390;
/** From this width the navigation is a rail instead of a bottom bar. */
export const MEDIUM_MIN_WIDTH = 600;
export const MEDIUM_WIDTH = 700;
/** From this width the navigation is a sidebar. */
export const EXPANDED_MIN_WIDTH = 840;
export const EXPANDED_WIDTH = 1024;
export const DESKTOP_WIDTH = 1440;
/** The height of the windows the specs set, that of a tall phone. */
export const VIEWPORT_HEIGHT = 844;
/** One width for each of the three forms of the shell's navigation. */
export const NAVIGATION_WIDTHS = [PHONE_WIDTH, MEDIUM_WIDTH, DESKTOP_WIDTH];
/** Why a spec that sets its own widths leaves out the phone project. */
export const WIDTHS_ARE_SET_HERE = 'Widths are set here: one project is enough';
