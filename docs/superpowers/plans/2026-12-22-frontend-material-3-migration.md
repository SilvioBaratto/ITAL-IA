# Frontend Material 3 Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the ITAL-IA frontend on Angular Material 3, keeping today's look, with Tailwind removed and packages current.

**Architecture:** One branch, one release. Tests and packages move first, then the Material theme and shared pieces, then the shell, then one screen per task. Tailwind stays installed until Task 16 so unmigrated screens keep working.

**Tech Stack:** Angular 22.3, Angular Material and CDK 22.3, TypeScript 6.0, SCSS, Vitest, Playwright, Lucide icons.

**Spec:** `docs/superpowers/specs/2026-12-22-frontend-material-3-migration-design.md`. Read it with this plan; its Theme and Component mapping tables are the source of values.

## Global Constraints

- Work in `/Users/silviobaratto/worktrees/ital-ia-material3`, branch `feature/frontend-material-3`. Commands run from `frontend/` unless stated. Do not push or open a PR without the owner's yes; never merge.
- No changes under `api/`.
- Angular 22.3; TypeScript `>=6.0 <6.1`; `@angular/material` and `@angular/cdk` on the same version; `"engines": { "node": "24.x" }`.
- Install with `--legacy-peer-deps`. Plain `npm install` must also succeed (Vercel).
- Breakpoints: 600 / 840 / 1200 / 1600px, and no others.
- Interface text is Italian, sentence case, no final period on a single sentence.
- `index.html`'s viewport meta and zoom-blocking script stay unchanged.
- Component styles use `--mat-sys-*` and `--app-*` tokens: no hex or `rgb()` literals.
- Targets at least 48px (44px pointer-only).
- A container with an `aria-label` has a role that supports it; an accessible name starts with the visible text.
- Loading blocks use `<app-skeleton>` (Task 5); error blocks keep their retry button; vertical scroll containers carry `.scroll-pane`.
- `HorizontalScrollDirective` and `OnVisibleDirective` stay.
- Budgets: component style 6kB warning / 8kB error; initial bundle 500kB / 1MB. Raising one needs the owner's yes.
- Angular: standalone default (never set it), `OnPush`, signals, `input()`/`output()`, `inject()`, reactive forms, no `ngClass`/`ngStyle`, `host` object instead of host decorators, `NgOptimizedImage` for static images.
- Icons are Lucide; inside a Material button add `matButtonIcon` and set icon size and spacing yourself.
- Load the `material-3-angular` skill before UI tasks; follow `~/.claude/standards/` (the gate may require a `standards-reviewer` pass).
- Comments say why, never what. Commit messages end with the session's attribution line.
- Each task ends with `npm run build -- --configuration=production` and `npm test -- --watch=false` passing.

## Review Focus

1. A model answer containing raw HTML (`<img onerror>`, `<script>`): nothing executes. (Task 15)
2. A second bookmark replaces the first undo bar: "Annulla" affects only the item on screen. (Task 6)
3. The window crosses 600px while the saved detail or region picker is open: it still closes, and the page is not left inert or scroll-locked. (Tasks 8, 11)
4. Leaving the signed-in shell (sign out) while an undo bar is open: the bar closes. (Task 8)
5. A 40+ character comune or place name on a 360px screen: wraps or truncates, no horizontal page scroll. (Tasks 12, 13)

## File structure

```
frontend/src/
  theme.scss                               global entry: mat.theme, overrides, partials below
  styles/_theme-colors.scss                generated palettes
  styles/_app-tokens.scss                  --app-* tokens
  styles/_breakpoints.scss                 @include bp.up(medium|expanded|large|extra-large)
  styles/_base.scss                        reset, body, focus, scrollbars, animations, safe areas
  app/shared/layout/                       shell + window-size-class.service.ts
  app/shared/navigation/                   nav-bar.ts, nav-rail.ts, top-bar.ts
  app/shared/sidebar/                      expanded navigation (>= 840px)
  app/shared/{skeleton,swipe-to-close,region-picker,confirm-dialog}/
  app/shared/toast/toast-snackbar.ts
  app/services/chat-actions.service.ts     replaces mobile-chat-bridge.service.ts
  app/pages/chatbot/                       chatbot + chat-empty-state, chat-answer, chat-bookmarks.service
  app/pages/saved/saved-detail.ts
  app/auth/auth-error.ts
frontend/e2e/support/                      fake backend used by screenshots and UI tests
```

---

### Task 1: Fake backend and reference screenshots

**Files:**
- Create: `frontend/e2e/support/mock-backend.ts`, `frontend/e2e/support/mock-data.ts`, `frontend/e2e/visual.spec.ts`
- Modify: `frontend/playwright.config.ts` (add `webServer: { command: 'npm start', url: 'http://localhost:4200', reuseExistingServer: true }`), `.gitignore` (`frontend/e2e-screenshots/`, `frontend/test-results/`)

**Interfaces:**
- Produces: `mockBackend(page: Page, options?: { theme?: 'light' | 'dark'; signedIn?: boolean }): Promise<{ requests: { method: string; path: string }[] }>` (defaults light, signed in).

**Fake session:** written with `page.addInitScript` under `SUPABASE_STORAGE_KEY` (import from `../helpers/auth`): `access_token`/`refresh_token` `'e2e'`, `expires_at` one hour ahead, user `e2e-user`, `e2e@example.com`, `user_metadata.full_name` "Utente Prova", `app_metadata.provider` `google`, `created_at` `2026-01-15T10:00:00Z`.

**Routes** (`**/api/v1/**`, shapes from `src/app/models/`): `GET regions` (Friuli `hasKB: true`, Toscana `false`, groups upper-case), `GET|POST saved-items`, `DELETE saved-items/:id`, `GET poi`, `GET poi/stats`, `GET poi/:id`, `GET poi/:id/related`, `GET comuni` (`PaginatedComuneResponse`), `GET comuni/nearest`, `POST chat/stream`, `DELETE auth/account`. An unlisted `/api/v1` request fails the test. Also route `**/auth/v1/**` so nothing reaches Supabase. The API is another origin in development, so every fulfilled response sets `access-control-allow-origin: http://localhost:4200` and `access-control-allow-credentials: true`.

**Data:** 2 saved items (RESTAURANT, MUSEUM); 8 POIs with `total: 14` so paging exists, one comune named "San Giovanni al Natisone e Manzano di Sopra"; 3 comuni. The chat stream is one SSE line, `data: {"type":"complete","done":true,"data":{…}}`, with text "Il Friuli offre vini bianchi eccellenti [1].", one source, one table ("Vini": Vino, Zona), one image (`/assets/regions/friuli-venezia-giulia.webp`), one link, one map link.

- [ ] **Step 1: Install and record the starting state**

Run: `npm ci --legacy-peer-deps && npm run build -- --configuration=production`
Expected: build succeeds. Save the "Initial total" figure in the task report; Task 17 compares against it.

- [ ] **Step 2: Write the failing test**

```ts
test('signed-in shell renders with the fake backend', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/');
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('log')).toBeVisible();
});
```

Run: `npx playwright test e2e/visual.spec.ts --project=desktop` — Expected: FAIL (`mockBackend` not defined).

- [ ] **Step 3: Implement the support files; rerun** — Expected: PASS.

- [ ] **Step 4: Add the screenshot matrix**

Screens: `login`, `forgot-password`, `update-password` (signed out for the first two), `chat-empty`, `chat-answer` (type a question, send, wait for the source), `saved`, `saved-detail`, `italiapedia`, `italiapedia-region`, `italiapedia-poi`, `profile`, `not-found`. Widths 390, 700, 1024, 1440 (height 844), both themes. Path: `e2e-screenshots/${process.env['SHOTS_SET'] ?? 'baseline'}/<screen>-<width>-<theme>.png`, `fullPage: true`.

Run: `SHOTS_SET=baseline npx playwright test e2e/visual.spec.ts --project=desktop`
Expected: PASS, 96 files.

- [ ] **Step 5: Commit** — `test(frontend): fake backend and reference screenshots before the redesign`

---

### Task 2: Unit tests on Vitest

**Files:** Modify `frontend/angular.json`, `frontend/tsconfig.spec.json`, `frontend/package.json`, all `frontend/src/**/*.spec.ts`

**Interfaces:**
- Produces: `npm test -- --watch=false` runs Vitest; spec globals are `describe/it/expect/vi`.

- [ ] **Step 1: Record the Karma result**

Run: `npm test -- --watch=false --browsers=ChromeHeadless`
Expected: note the spec count and any failure that already exists.

- [ ] **Step 2: Switch the runner**

`npm i -D vitest@^4 jsdom --legacy-peer-deps`. In `angular.json` set `test` to builder `@angular/build:unit-test` with options `{ "tsConfig": "tsconfig.spec.json", "buildTarget": "frontend:build:development", "runner": "vitest" }`. In `tsconfig.spec.json` set `types: ["vitest/globals"]`.

- [ ] **Step 3: Port the specs**

Run `npx ng generate @schematics/angular:refactor-jasmine-vitest`, then finish by hand: `done` callbacks become `async`/`await` (`firstValueFrom`), `jasmine.clock` becomes `vi.useFakeTimers`, `window.matchMedia` is stubbed with `vi.stubGlobal` and undone with `vi.unstubAllGlobals` (jsdom has none).

Run: `npm test -- --watch=false` — Expected: the same spec count as Step 1, all passing.

- [ ] **Step 4: Remove `karma*`, `jasmine-core`, `@types/jasmine`; rerun the tests**

- [ ] **Step 5: Commit** — `test(frontend): move unit tests from Karma to Vitest`

---

### Task 3: Angular 22 and current packages

**Files:** Modify `frontend/package.json`, `package-lock.json`, `tsconfig*.json`, `Dockerfile`, `.github/workflows/ci.yml`; create `frontend/.dockerignore`

- [ ] **Step 1: Upgrade Angular** (clean tree first)

`npx ng update @angular/core@22 @angular/cli@22`, then `npm i @angular/material@22.3 @angular/cdk@22.3 --legacy-peer-deps`. Do not run `ng add @angular/material` (it injects Roboto and a stock theme). Where `ng update` adds a non-`OnPush` change detection strategy, set `OnPush`.

- [ ] **Step 2: Upgrade the rest**

`typescript@~6.0`; latest `@lucide/angular`, `@supabase/supabase-js`, `marked`, `tslib`, `@playwright/test`; `vitest` and `jsdom` to the newest the Angular build peer range accepts. `rxjs` stays `~7.8`. Read the `marked` 18 release notes against `shared/pipes/markdown.pipe.ts`.

- [ ] **Step 3: Align Node and CI**

`engines.node` `"24.x"`; `node-version: 24` in `ci.yml`; `FROM node:24-alpine` in `Dockerfile`; add `npm test -- --watch=false` to the frontend CI job; `.dockerignore` lists `node_modules`, `dist`, `.angular`, `e2e-screenshots`, `test-results`, `playwright-report`.

- [ ] **Step 4: Verify**

Run each; all succeed: `npx tsc --noEmit -p tsconfig.app.json`; `npm run build -- --configuration=production`; `npm test -- --watch=false`; `npx playwright test e2e/visual.spec.ts --project=desktop --grep "fake backend"`; `npm install` without flags in a scratch copy holding only `package.json` and the lockfile; `docker build -t italia-fe-check .` (if Docker is not running, report it as not run).

- [ ] **Step 5: Commit** — `build(frontend): upgrade to Angular 22 and add Angular Material`

---

### Task 4: Theme and global styles

**Files:**
- Create: `src/theme.scss`, `src/styles/{_theme-colors,_app-tokens,_breakpoints,_base}.scss`, `e2e/theme.spec.ts`
- Modify: `angular.json` (`"styles": ["src/theme.scss", "src/styles.css"]`, `"stylePreprocessorOptions": { "includePaths": ["src/styles"] }`)

**Interfaces:**
- Produces: all roles of the spec's Theme table as `--mat-sys-*`; app tokens `--app-{brand,text-subtle,success,warning,gold,info,border-muted,on-image,image-scrim}`; component SCSS does `@use 'breakpoints' as bp;` then `@include bp.up(expanded) { … }`.

- [ ] **Step 1: Write the failing test**

```ts
const probe = (page: Page, value: string, property = 'color') =>
  page.evaluate(([v, p]) => {
    const el = document.body.appendChild(document.createElement('div'));
    el.style.setProperty(p, v);
    const out = getComputedStyle(el).getPropertyValue(p);
    el.remove();
    return out;
  }, [value, property] as const);

for (const [theme, primary, surface, brand] of [
  ['light', 'rgb(176, 78, 49)', 'rgb(250, 248, 245)', 'rgb(196, 93, 62)'],
  ['dark', 'rgb(212, 115, 90)', 'rgb(26, 22, 20)', 'rgb(212, 115, 90)'],
] as const) {
  test(`tokens carry the brand in ${theme}`, async ({ page }) => {
    await mockBackend(page, { theme });
    await page.goto('/');
    expect(await probe(page, 'var(--mat-sys-primary)')).toBe(primary);
    expect(await probe(page, 'var(--mat-sys-surface)', 'background-color')).toBe(surface);
    expect(await probe(page, 'var(--app-brand)')).toBe(brand);
    expect(await probe(page, 'var(--mat-sys-body-large)', 'font')).toContain('17px');
  });
}
```

Run: `npx playwright test e2e/theme.spec.ts --project=desktop` — Expected: FAIL.

- [ ] **Step 2: Generate the palettes**

`npx ng generate @angular/material:theme-color --primary-color=#b04e31 --tertiary-color=#2d4a7a --neutral-color=#847668 --neutral-variant-color=#847668 --directory=src/styles/`

- [ ] **Step 3: Write `theme.scss`**

`html { color-scheme: light; @include mat.theme((color: (primary: …, tertiary: …), typography: (plain-family: "'DM Sans', system-ui, sans-serif", brand-family: "'Bricolage Grotesque', system-ui, sans-serif"), density: 0), $overrides); }` plus `html.dark { color-scheme: dark; }`. `$overrides` merges (a) every role of the spec's Theme table as `role: light-dark(light, dark)` and (b) the type scale. Type shorthand and size are separate tokens, so each role needs all three:

```scss
$type-scale: (
  label-small: (0.6875rem, 1rem), label-medium: (0.8125rem, 1.125rem), label-large: (0.9375rem, 1.375rem),
  body-small: (0.8125rem, 1.125rem), body-medium: (0.9375rem, 1.375rem), body-large: (1.0625rem, 1.625rem),
  title-small: (0.9375rem, 1.375rem), title-medium: (1.0625rem, 1.625rem), title-large: (1.25rem, 2rem),
  headline-small: (1.5rem, 2.125rem), headline-medium: (2rem, 2.6875rem), headline-large: (2.25rem, 2.75rem),
  display-small: (2.75rem, 3.0625rem),
);

@function type-overrides($scale) {
  $result: ();
  @each $role, $pair in $scale {
    $size: list.nth($pair, 1);
    $line: list.nth($pair, 2);
    $result: map.merge($result, (
      '#{$role}-size': $size,
      '#{$role}-line-height': $line,
      '#{$role}': #{'var(--mat-sys-#{$role}-weight) #{$size} / #{$line} var(--mat-sys-#{$role}-font)'},
    ));
  }
  @return $result;
}
```

Component overrides, on `html`:

```scss
@include mat.button-overrides((
  filled-container-shape: 8px, outlined-container-shape: 8px, text-container-shape: 8px,
  tonal-container-shape: 8px, protected-container-shape: 8px));
@include mat.card-overrides((elevated-container-shape: 16px, outlined-container-shape: 16px, filled-container-shape: 16px));
@include mat.dialog-overrides((container-shape: 16px));
@include mat.chips-overrides((container-shape-radius: 9999px));
@include mat.strong-focus-indicators((border-color: var(--mat-sys-primary), border-width: 2px));
```

- [ ] **Step 4: Write the partials**

`_app-tokens.scss`: the spec's app tokens with `light-dark()`, plus `--app-on-image: #fff` and `--app-image-scrim: rgb(0 0 0 / 70%)` for text over photos. `_breakpoints.scss`: `$widths: (medium: 600px, expanded: 840px, large: 1200px, extra-large: 1600px)` and `@mixin up($class)` as a `min-width` query. `_base.scss`, replacing what Tailwind's reset did: `box-sizing: border-box`; zero default margins on headings, paragraphs, lists, `dl`, `figure`; `img, svg { display: block; max-width: 100% }`; buttons and inputs inherit font; body uses `surface`, `on-surface`, `body-large`; inputs at least 16px below 600px; `.sr-only`; `.pb-safe`; the `fade-in-up` and `slide-in` animations behind `prefers-reduced-motion: no-preference`; the reduced-motion override and theme-transition rules from `styles.css`; thin scrollbars under `(pointer: fine)` on `.scroll-pane`.

- [ ] **Step 5: Rerun the theme test** — Expected: PASS. Build passes.

- [ ] **Step 6: Commit** — `feat(frontend): Material 3 theme carrying the ITAL-IA colours and type`

---

### Task 5: Window size, skeleton, swipe to close

**Files:** Create under `src/app/shared/`: `layout/window-size-class.service.ts`, `skeleton/skeleton.ts`, `swipe-to-close/swipe-to-close.directive.ts`, each with a `.spec.ts`

**Interfaces:**
- Produces:
  - `type WindowSizeClass = 'compact' | 'medium' | 'expanded' | 'large' | 'extraLarge'`; `WindowSizeClassService.current: Signal<WindowSizeClass>` (CDK `BreakpointObserver`, `min-width` queries only, so fractional widths always match a class).
  - `<app-skeleton width="6rem" height="1rem" radius="…" />`: string inputs, `aria-hidden="true"`, shimmer only when motion is allowed.
  - `[appSwipeToClose]` with `swipedDown = output<void>()`: fires after a downward drag over 80px that began with the host scrolled to the top; the host follows the finger.

- [ ] **Step 1: Write the failing tests** (fake `BreakpointObserver` reporting a given set of matching queries; touch events as `Object.assign(new Event('touchstart'), { touches: [{ clientY: 0 }] })`)

```ts
it('is compact when no query matches', () => expect(classFor([])).toBe('compact'));
it('is expanded from 840px', () => expect(classFor(['(min-width: 600px)', '(min-width: 840px)'])).toBe('expanded'));
it('emits after a 100px drag down', () => { drag(0, 100); expect(closed).toBe(1); });
it('ignores a 50px drag', () => { drag(0, 50); expect(closed).toBe(0); });
it('hides the skeleton from assistive technology', () => expect(host.getAttribute('aria-hidden')).toBe('true'));
```

- [ ] **Step 2: Run them** — Expected: FAIL. **Step 3: Implement.** **Step 4: Rerun** — PASS.
- [ ] **Step 5: Commit** — `feat(frontend): window size classes, skeleton and swipe-to-close`

---

### Task 6: Undo notices on MatSnackBar

**Files:**
- Create: `src/app/shared/toast/toast-snackbar.ts`, `src/app/services/toast.service.spec.ts`
- Modify: `services/toast.service.ts`, `shared/layout/layout.{ts,html}` (drop `<app-toast />`), `pages/saved/saved.ts`, `theme.scss` (`.app-toast` bottom margin: `calc(5rem + env(safe-area-inset-bottom))` below 600px, `1.5rem` above)
- Delete: `src/app/shared/toast/toast.ts`

**Interfaces:**
- Produces: `type ToastPersistence = 'timed' | 'until-closed'`; `ToastService.show(message: string, undoAction?: () => void, persistence: ToastPersistence = 'timed'): void`; `ToastService.dismiss(): void`.
- The component takes `{ message: string; undoAction?: () => void }` through `MAT_SNACK_BAR_DATA`: "Annulla" when there is an undo, and a close button labelled "Chiudi notifica".
- Open with `duration` 5000 or 0, `announcementMessage: message` (a component snack bar announces nothing without it), `panelClass: 'app-toast'`.

- [ ] **Step 1: Write the failing tests** (spy on `MatSnackBar.prototype.openFromComponent`; provide `MATERIAL_ANIMATIONS` disabled)

```ts
it('closes a timed notice after 5 s', () => { service.show('Salvato nei preferiti', undo);
  expect(open.mock.calls[0][1]?.duration).toBe(5000); });
it('keeps a removal notice until closed', () => { service.show('Rimosso', undo, 'until-closed');
  expect(open.mock.calls[0][1]?.duration).toBe(0); });
it('runs only the visible notice\'s undo', () => { service.show('A', undoA); service.show('B', undoB);
  clickButton('Annulla');
  expect(undoB).toHaveBeenCalledOnce(); expect(undoA).not.toHaveBeenCalled(); });
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement;** `saved.ts` `removeItem` passes `'until-closed'`. **Step 4: Rerun** — PASS.
- [ ] **Step 5: Commit** — `feat(frontend): undo notices on Material's snack bar`

---

### Task 7: One region picker

**Files:** Create `src/app/shared/region-picker/{region-picker.ts,region-picker.service.ts,region-picker.scss,region-picker.spec.ts}`

**Interfaces:**
- Consumes: `WindowSizeClassService`, `[appSwipeToClose]`, `RegionService.{regions,selectedRegion,selectRegion(id)}`.
- Produces: `RegionPickerService.open(): void` — `MatBottomSheet` when compact, otherwise `MatDialog` (width 420px, maxHeight 80dvh).

Content: `h2` "Scegli la regione"; search input labelled "Cerca regione" (ArrowDown moves into the list); `mat-selection-list` (`multiple=false`, `aria-label="Regioni"`) grouped Nord, Centro, Sud, Isole; "In arrivo" beside regions with `hasKB` false, which stay selectable; "Nessuna regione trovata"; close button "Chiudi". Matching keeps the rule in `region-bottom-sheet.ts` (`filteredGroups`). The component closes whichever of `MatDialogRef` / `MatBottomSheetRef` it was given.

- [ ] **Step 1: Write the failing tests**

```ts
it('lists groups in the order Nord, Centro, Sud, Isole', …);
it('filters by name', …);        // 'tosc' → one option, text contains 'Toscana' and 'In arrivo'
it('selects a region without content and closes', …);  // selectedRegion().id === 'toscana', close called once
it('says when nothing matches', …);                    // 'zzz' → 'Nessuna regione trovata'
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Rerun** — PASS.
- [ ] **Step 5: Commit** — `feat(frontend): a single region picker for sheet and dialog`

---

### Task 8: Shell, navigation and the single composer

**Files:**
- Create: `services/chat-actions.service.ts` (+spec), `shared/navigation/{nav-bar,nav-rail,top-bar}.ts`, `shared/layout/layout.scss`, `shared/sidebar/sidebar.scss`, `e2e/shell.spec.ts`
- Modify: `shared/layout/layout.{ts,html}`, `shared/sidebar/sidebar.{ts,html}`, `shared/nav-item.ts`, `shared/chat-input/chat-input.ts`, `pages/chatbot/chatbot.{ts,html}`, `pages/italiapedia/poi/italiapedia-poi.ts`, `app.routes.ts`
- Delete: `services/mobile-chat-bridge.service.{ts,spec.ts}`, `shared/{bottom-tab-bar,region-selector,region-bottom-sheet}/`, the empty `layout.css` and `sidebar.css`

**Interfaces:**
- Consumes: `WindowSizeClassService`, `RegionPickerService.open()`, `ToastService.dismiss()`.
- Produces:
  - `ChatActionsService { readonly draft: WritableSignal<string>; readonly newChatRequests: Signal<number>; requestNewChat(): void }`. `draft` is the composer text and survives navigation.
  - `NavItem { route: string; exact: boolean; icon: NavIcon; label: string }`, labels Chat, Italiapedia, Salvati.
  - `data-testid`: `nav-bar`, `nav-rail`, `sidebar`; each is in the DOM only at its widths. Each navigation landmark is `aria-label="Navigazione principale"`.

Shell: `mat-sidenav-container autosize`, `mat-sidenav mode="side"` open from 600px, `<main id="main-content" tabindex="-1">`, nav bar under `main` when compact. Pages keep their own scroll containers. Contents of top bar, rail and sidebar follow the spec's Layout section; on phones the avatar button ("Menu account") opens a `mat-menu` with Profilo, position, theme ("Passa al tema scuro" / "Passa al tema chiaro") and Esci. The position control is hidden when unavailable or denied, as today. Skip link "Vai al contenuto" focuses `main` in code (with `<base href="/">` a fragment link reloads). Route announcer "Pagina: <title>". `LayoutComponent` `ngOnDestroy` calls `toast.dismiss()`.

Composer: `cdkTextareaAutosize` up to 168px, Enter sends, Shift+Enter adds a line, label "Messaggio", placeholder "Chiedimi qualsiasi cosa sull'Italia", button "Invia messaggio". It renders in the chat page at every width.

Route titles: Accesso, Password dimenticata, Nuova password, Chat, Salvati, Italiapedia, Italiapedia — Regione, Italiapedia — Punto di interesse, Profilo, 404 — Pagina non trovata.

- [ ] **Step 1: Write the failing tests**

```ts
for (const [width, shown] of [[599, 'nav-bar'], [600, 'nav-rail'], [839, 'nav-rail'], [840, 'sidebar']] as const)
  test(`only ${shown} at ${width}px`, …);   // count 1 for `shown`, 0 for the other two
test('new chat from Salvati opens an empty chat', …);
test('the draft survives leaving the chat', …);       // type "ciao", go to Salvati and back → value "ciao"
test('the region button opens a sheet on phones and a dialog from 600px', …);
test('widening from phone with the picker open leaves the page usable', …); // open at 390, resize 1024, Escape, main has no inert, a nav link works
test('signing out closes an undo notice', …);         // remove a saved item, sign out, no .app-toast
```

Unit: `requestNewChat()` increases `newChatRequests()`.

- [ ] **Step 2: Run** `npx playwright test e2e/shell.spec.ts --project=desktop` — FAIL.
- [ ] **Step 3: Implement** (load the skill's mapping §4 first). The chat page's reset effect reads `newChatRequests()`; `openInChat()` sets `draft` and navigates to `/` without sending.
- [ ] **Step 4: Rerun** — PASS; unit tests and build pass.
- [ ] **Step 5: Commit** — `feat(frontend): adaptive Material 3 navigation and one chat composer`

---

### Task 9: Sign-in and password screens

**Files:** Create `src/app/auth/auth-error.ts` (+spec); modify `services/auth.service.ts` (+spec), `auth/{login,forgot-password,update-password}/` (`.css` → `.scss`), `e2e/auth.spec.ts` (public tests)

**Interfaces:**
- Produces: `toItalianAuthError(message: string): string`, used for every `message` `AuthService` returns. Success messages become Italian too.

| Supabase message matches | Italian |
|---|---|
| invalid login credentials | Email o password non corretti |
| rate limit, too many requests, for security purposes | Troppi tentativi. Riprova tra qualche minuto |
| should be different from the old password | La nuova password deve essere diversa da quella attuale |
| password should be at least N | La password deve avere almeno N caratteri |
| invalid email, unable to validate email | Indirizzo email non valido |
| session missing or expired, jwt expired | Sessione scaduta. Richiedi un nuovo link |
| anything else | Qualcosa è andato storto. Riprova |

Fixed copy: login "Bentornato", "Accedi con Google", "Accesso con Google non riuscito. Riprova". Forgot password: `h1` "Reimposta la password", label "Email", "Invia il link" / "Invio in corso…", success "Controlla la posta: ti abbiamo inviato un link per reimpostare la password", "Torna all'accesso". Update password: `h1` "Nuova password", labels "Nuova password" and "Conferma password", "Aggiorna la password" / "Aggiornamento in corso…", "Le password non coincidono", "Password aggiornata", "Nessuna sessione di recupero trovata", "Reimposta la password". Translate the remaining paragraphs to match.

Controls: `mat-card`, `mat-form-field appearance="outline"`, `mat-error`, `matButton="filled"` with `[showProgress]`, `[disabled]` plus `disabledInteractive`, and an `aria-label` equal to the label while busy (skill gotcha 15). Success colour `--app-success`. Google logo keeps its brand fills, `aria-hidden="true"`.

- [ ] **Step 1: Write the failing tests** — one `auth-error.spec.ts` case per table row; update the public `auth.spec.ts` tests to the copy above and add `test('mismatched passwords say so in Italian', …)` with a signed-in fake session.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Rerun** — PASS.
- [ ] **Step 5: Commit** — `feat(frontend): Material sign-in and password screens in Italian`

---

### Task 10: Profile and 404

**Files:** Create `shared/confirm-dialog/confirm-dialog.ts`, `e2e/profile.spec.ts`; modify `pages/profile/*`, `pages/not-found/not-found.ts`

**Interfaces:**
- Produces: `ConfirmDialogComponent`, data `{ title: string; message: string; confirmLabel: string }`, closes `true` or `false`; open with `role: 'alertdialog'`, `maxWidth: '400px'`; "Annulla" comes first in the DOM.

Profile: visible `h1` "Profilo" at every width; `mat-card`s; delete confirmation titled "Eliminare l'account?", confirm "Elimina account", today's warning as message; errors stay inline with `role="alert"`. 404: `matButton` "Torna alla home", no redundant `role="main"`.

- [ ] **Step 1: Write the failing tests**

```ts
test('the profile heading shows on a phone', …);
test('cancelling account deletion sends nothing', …);  // alertdialog opens, Annulla, no DELETE auth/account in requests
test('confirming deletes the account', …);             // one DELETE auth/account
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Rerun** — PASS.
- [ ] **Step 5: Commit** — `feat(frontend): profile with a confirm dialog, and 404`

---

### Task 11: Saved page

**Files:** Create `pages/saved/{saved-detail.ts,saved.scss}`, `e2e/saved.spec.ts`; modify `pages/saved/saved.{ts,html}`; delete `saved.css`

**Interfaces:**
- Consumes: `WindowSizeClassService`, `[appSwipeToClose]`, `<app-skeleton>`, `ToastService.show(…, 'until-closed')`.
- Produces: `SavedDetailComponent`, data `{ item: SavedItem }` from `MAT_DIALOG_DATA` or `MAT_BOTTOM_SHEET_DATA`, closes with `'removed'` or nothing; the page removes the item with its existing `removeItem`.

Open as bottom sheet when compact, else dialog (560px, `maxHeight: 85dvh`). Cards: `mat-card appearance="outlined"`; a button covering the content, labelled "Vedi dettagli di <name>"; beside it "Apri <name> su Maps" and "Rimuovi <name> dai salvati". Filters: `mat-chip-listbox` "Filtra per regione" and "Filtra per categoria". Visually hidden `h1` "Salvati". The hand-written focus trap, scroll lock and touch handlers are deleted.

- [ ] **Step 1: Write the failing tests**

```ts
test('a card opens a dialog on desktop and a sheet on phones', …);
test('Rimuovi on a card does not open the detail', …);
test('the removal notice stays and Annulla restores', …); // visible after 6 s; Annulla → one POST saved-items
test('the detail stays usable when the window widens', …); // open at 390, resize 1024, Escape, then a filter chip responds
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Rerun** — PASS.
- [ ] **Step 5: Commit** — `feat(frontend): saved places with Material cards, chips and detail sheet`

---

### Task 12: Italiapedia landing and shared cards

**Files:** Modify `pages/italiapedia/landing/*`, `shared/{region-card,poi-card,breadcrumb}/`; create `e2e/italiapedia.spec.ts`

Visually hidden `h1` "Italiapedia" present while loading (the hero title becomes `h2`). `RegionCardComponent`: `mat-card`, `NgOptimizedImage` with `fill`, today's image fallback, scrim and text from `--app-image-scrim` / `--app-on-image`; a region without content is not a link and keeps `aria-disabled="true"` with "In arrivo". `PoiCardComponent`: name is an `h3`. Breadcrumb `aria-label="Percorso"`, without `tabindex` on the `nav`. Inputs of all three components are unchanged.

- [ ] **Step 1: Write the failing tests**

```ts
test('the landing page has a heading before data arrives', …);  // delay poi/stats
test('a region without content is not a link', …);             // Toscana has no link role
test('the landing page does not scroll sideways at 360px', …); // scrollWidth <= clientWidth
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Rerun** — PASS.
- [ ] **Step 5: Commit** — `feat(frontend): Italiapedia landing on Material cards`

---

### Task 13: Italiapedia region page

**Files:** Create `shared/comune-combobox/comune-search.ts` (+spec), `pages/italiapedia/region/italiapedia-region.scss`; modify `shared/comune-combobox/comune-combobox.ts`, `pages/italiapedia/region/italiapedia-region.{ts,html}`, `e2e/italiapedia.spec.ts`

**Interfaces:**
- Produces: `searchComuni(comuni: Comune[], query: string, limit = 20): Comune[]`, the scoring moved unchanged out of `comune-combobox.ts`; an empty query returns all, sorted by name.
- `ComuneComboboxComponent` keeps its inputs and outputs, now `mat-form-field` + `matAutocomplete`, `mat-label` "Comune", clear button "Rimuovi il filtro comune".

Category filters: `mat-chip-listbox` "Categorie"; the geo filter is a removable chip. A "Carica altri" button calls `loadMoreCategory(category)` while `hasMore(section)` in the paged view; `appOnVisible` stays. The page host gets `hostDirectives: [CdkScrollable]` so overlays follow its scroll. Delete the two unused `trackBy` methods.

- [ ] **Step 1: Write the failing tests**

```ts
it('ignores accents', () => expect(names(searchComuni(list, 'forli'))).toContain('Forlì'));
it('ranks a word match', () => expect(names(searchComuni(list, 'vito'))[0]).toBe('San Vito al Tagliamento'));
test('a comune can be picked with the keyboard', …);   // type, ArrowDown, Enter → field shows the name
test('Carica altri loads the next page', …);
test('a very long comune name does not widen the page at 360px', …);
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Rerun** — PASS.
- [ ] **Step 5: Commit** — `feat(frontend): region page with Material autocomplete and chips`

---

### Task 14: Italiapedia place page

**Files:** Create `pages/italiapedia/poi/italiapedia-poi.scss`; modify `italiapedia-poi.{ts,html}`, `e2e/italiapedia.spec.ts`; delete `italiapedia-poi.css`

Actions: "Apri in Maps" (filled, tertiary), "Sito web" (outlined), "Salva" toggle with `aria-pressed`. Accessible names start with the visible text ("Apri in Maps (nuova finestra)"). The bottom action bar (`data-testid="poi-action-bar"`) exists only when compact, above the nav bar; from 600px actions are inline. Visually hidden `h1` "Punto di interesse" while loading. Delete `trackByPoiId`.

- [ ] **Step 1: Write the failing tests**

```ts
test('Chiedi alla chat fills the composer without sending', …);
// composer value "Parlami di <name> a Friuli Venezia Giulia"; no POST chat/stream in requests
test('the action bar shows only on phones', …);
```

- [ ] **Step 2: Run** — FAIL (the second test). **Step 3: Implement.** **Step 4: Rerun** — PASS.
- [ ] **Step 5: Commit** — `feat(frontend): place page with Material actions`

---

### Task 15: Chat page

**Files:** Create `pages/chatbot/{chat-empty-state,chat-answer}.ts`, `chat-bookmarks.service.ts` (+spec), their `.scss`, `chatbot.scss`, `e2e/chat.spec.ts`; modify `chatbot.{ts,html}`, `shared/pipes/markdown.pipe.{ts,spec.ts}`, `services/chat.service.{ts,spec.ts}`; delete `chatbot.css`

**Interfaces:**
- `ChatEmptyStateComponent`: inputs `regionName: string`, `hasKb: boolean`, `prompts: ExploreCategory[]`, `loading: boolean`, `error: boolean`; outputs `prompt: string`, `retry: void`. Holds the `h1` "Scopri <region>".
- `ChatAnswerComponent`: input `message: ChatMessage` (required). Text, images, links, maps, tables, sources.
- `ChatBookmarksService { categoryOf(name: string, richContent?: RichContent): SavedItemCategory; isSaved(name: string, category: SavedItemCategory): boolean; toggle(target: { kind: 'image' | 'link' | 'map'; name: string; url: string; richContent?: RichContent }): void }`, taken from `chatbot.ts` with the same category rules, field mapping and notice texts.

Markdown pipe order: `marked.parse` → `sanitizer.sanitize(SecurityContext.HTML, …)` → citation buttons → table wrapper → `bypassSecurityTrustHtml`. Model output is untrusted, and only our own buttons are added after sanitising. The sanitiser writes non-ASCII letters as entities: assert on rendered text where it matters. Citation markup: `<sup class="citation-ref"><button type="button" data-citation="<msgId>-<n>" class="citation-link" aria-label="Fonte <n>">[<n>]</button></sup>`.

Tables get `<caption>` and `th scope="col"`. Once there are messages the page has a visually hidden `h1` "Chat". The region/knowledge-base/position chips above the composer show from 600px. Strings: log "Messaggi della chat"; suggestions "Domande suggerite"; fallback "Qualcosa è andato storto. Riprova"; announcement "Risposta dell'assistente: "; in `chat.service.ts` "Sessione scaduta. Accedi di nuovo" and "Nessuna risposta dal server". Typing dots stay `aria-hidden` without a label.

- [ ] **Step 1: Write the failing tests**

```ts
it('renders a citation as a button', () => expect(htmlOf(pipe.transform('[1]', 'm'))).toContain('<button type="button"'));
it('strips event handlers from model HTML', () => expect(htmlOf(pipe.transform('<img src="x" onerror="alert(1)">'))).not.toContain('onerror'));
it('drops scripts', () => expect(htmlOf(pipe.transform('<script>alert(1)</script>ok'))).not.toContain('<script'));
it('categorises a cantina as WINE', () => expect(service.categoryOf('Cantina Rossi')).toBe('WINE'));
test('Enter on a citation highlights its source', …);        // source item gets class citation-target-active
test('a citation without a source does nothing', …);         // text "[7]", click, no pageerror
```

- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Rerun** — PASS; no component style over 6kB.
- [ ] **Step 5: Commit** — `feat(frontend): chat page on Material, with keyboard citations and sanitised answers`

---

### Task 16: Remove Tailwind, dead code, update docs

**Files:** Delete `src/styles.css`, `.postcssrc.json`, `shared/inline-edit/`; modify `package.json`, `angular.json`, `src/index.html`, `public/manifest.webmanifest`, `e2e/{italia,auth}.spec.ts`, `/CLAUDE.md` of the repo; create `frontend/CHANGELOG.md`

- [ ] **Step 1: Remove** — `npm uninstall tailwindcss @tailwindcss/postcss --legacy-peer-deps`; `styles` becomes `["src/theme.scss"]`; drop unused imports and injections, the unused `icon` fields in `category-badge.ts` and `explore.model.ts`; category badge colours move to `--app-*` tokens at a 10% mix.
- [ ] **Step 2: Italian in the static files** — `<html lang="it">`, title "ITAL-IA — Scopri le regioni d'Italia", body without classes, manifest name and description; sidebar tagline "Scopri le regioni d'Italia".
- [ ] **Step 3: Check nothing is left** (from the repo root)

Run: `grep -rnE "tailwind|@apply|@theme|@utility|postcss" frontend/src frontend/angular.json frontend/package.json; grep -rnE "(^|[\" ])(sm|md|lg):|text-text|bg-surface-|border-border|shimmer-bg" frontend/src frontend/e2e`
Expected: no output.

- [ ] **Step 4: Rewrite the old browser tests** — `italia.spec.ts` and `auth.spec.ts` use roles, labels and `data-testid`, in Italian; every behaviour they covered stays covered.
- [ ] **Step 5: Docs** — update the frontend sections of `CLAUDE.md`; `CHANGELOG.md` entry `1.0.0` and the same version in `package.json`.
- [ ] **Step 6: Commit** — `refactor(frontend): remove Tailwind and unused code`

---

### Task 17: Full verification

- [ ] **Step 1: Screenshots** — `SHOTS_SET=after npx playwright test e2e/visual.spec.ts --project=desktop` (update its selectors if needed). Open each baseline/after pair; list every visible difference and whether the spec calls for it. Fix the rest.
- [ ] **Step 2: Breakpoints** — 599/600, 839/840, 1199/1200, 1599/1600 on every screen; no horizontal page scroll.
- [ ] **Step 3: Keyboard and audit** — tab through each screen; run the skill's `references/review-checklist.md` over `frontend/src`; measure any colour pair not in the spec with `scripts/contrast.py`.
- [ ] **Step 4: Build matrix** — `npm ci --legacy-peer-deps`, plain `npm install` in a scratch copy, production build (compare initial total with Task 1; stop and ask if a budget would need raising), all unit and Playwright tests, `docker build`.
- [ ] **Step 5: Real backend** — if `TEST_EMAIL`, `TEST_PASSWORD` and `api/.env` are available, run the credentialed tests; otherwise report them as not run.
- [ ] **Step 6: Report and stop** — what was verified, what was not, the differences list, and that the workspace-level `CLAUDE.md` still calls ITAL-IA a Tailwind project (edit it only with the owner's yes). Ask before pushing the branch or opening the pull request.
