import { ActivatedRouteSnapshot, BaseRouteReuseStrategy } from '@angular/router';

/** The route data key that asks for a page to be built anew when its path parameters change. */
export const REBUILD_ON_PARAM_CHANGE = 'rebuildOnParamChange';

/**
 * Reuses pages as Angular does, except on routes with {@link REBUILD_ON_PARAM_CHANGE} in their
 * data: going from one set of path parameters to another builds such a page anew.
 */
export class RebuildOnParamChangeStrategy extends BaseRouteReuseStrategy {
  override shouldReuseRoute(
    future: ActivatedRouteSnapshot,
    current: ActivatedRouteSnapshot,
  ): boolean {
    if (!super.shouldReuseRoute(future, current)) return false;
    if (!future.data[REBUILD_ON_PARAM_CHANGE]) return true;
    return Object.entries(future.params).every(([name, value]) => current.params[name] === value);
  }
}
