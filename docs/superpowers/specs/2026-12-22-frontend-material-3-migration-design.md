# ITAL-IA frontend: migration to Angular Material 3

Date: 2026-12-22. Branch: `feature/frontend-material-3`, cut from `main`.

## Intent

The app keeps its look (terracotta, azulejo blue, warm off-white and near-black surfaces, Bricolage
Grotesque and DM Sans, light and dark) and is rebuilt on Angular Material 3, so that it behaves well at
every window width, is accessible, runs on current packages and no longer uses Tailwind.

## Goals

- Every screen under `frontend/` is built from Angular Material and the CDK, styled with `--mat-sys-*`
  tokens and a small set of app tokens.
- Tailwind is gone: packages, `.postcssrc.json`, `@theme` / `@utility` / `@apply`, and every utility
  class in templates, TypeScript strings and end-to-end selectors.
- All frontend packages are on their latest mutually compatible versions.
- Material 3 rules for adaptive layout, accessibility and interface copy are followed.
- The whole interface is in Italian.

## Non-goals

- No changes under `api/`. No new features. No data model changes.
- No server-side rendering and no i18n framework: Italian strings are written in place.
- The three overlapping category enums stay as they are.
- Answer language comes from the backend and is not touched. Follow-up suggestions are computed in the
  frontend and keep working as today.

## Anti-goals

These make the work a failure even if it builds and passes tests:

- A stock Material look: default palette, Roboto, Material Symbols.
- A half-migrated interface on the live site.
- Losing behaviour that exists today (keyboard navigation, undo on remove, swipe-down to close a sheet,
  safe-area insets, horizontal drag scrolling), except where this document says so.

## Constraints

- Angular 22.3 needs TypeScript `>=6.0 <6.1` and Node `^22.22.3 || ^24.15.0 || >=26`.
  `@angular/material` pins the same `@angular/cdk` version.
- Pushing `main` deploys the live site.
- Open PR #76 changes `api/` only. This work does not depend on it.
- CI and Docker install with `npm ci --legacy-peer-deps`; Vercel runs plain `npm install`. Both must work.
- `mat.theme` emits `light-dark()`, so the oldest supported Safari becomes 17.5.
- The code quality standard in `~/.claude/standards/` and `frontend/.claude/CLAUDE.md` apply (among
  others: reactive forms, `NgOptimizedImage` for static images, `OnPush`, signals).

## Approaches

1. **Screen by screen on one branch, one release at the end (chosen).** Small checkable steps; Tailwind
   and Material coexist on the branch until the last step; the live site changes once.
2. **Rewrite everything at once.** No overlap of two styling systems, but the app is broken for most of
   the work and mistakes surface late.
3. **Screen by screen, each released separately.** Smaller reviews, but visitors see two designs mixed
   for a while.

## Decisions taken by the owner

| Question | Decision |
|---|---|
| Brand colour fails small-text contrast | Use the existing hover shade `#b04e31` as primary; the original `#c45d3e` stays on the logo (splash screen and browser theme colour). In-app wordmarks keep the text colour they have today |
| Navigation by width | Phone: bottom bar. 600–839px: slim rail. 840px and up: today's sidebar |
| Interface language | Italian everywhere |
| Zoom blocking | **Keep it.** `index.html`'s viewport meta and gesture script stay as they are. Known accessibility gap (WCAG 1.4.4), accepted |

## Theme

`mat.theme` sets palettes (seeded from `#b04e31` and `#2d4a7a`), typography and density 0.
`mat.theme-overrides` then pins the roles below with `light-dark()`. Values are today's; where one
differs, it is for contrast. Roles not listed keep their generated values.

| Role | Light | Dark |
|---|---|---|
| `primary`, `secondary` | `#b04e31` | `#d4735a` |
| `on-primary`, `on-secondary` | `#ffffff` | `#1a1614` |
| `primary-container`, `secondary-container` | `#fdf0ec` | `#2a1f1a` |
| `on-primary-container`, `on-secondary-container` | `#b04e31` | `#e08570` |
| `tertiary` | `#2d4a7a` | `#6b8fc0` |
| `on-tertiary` | `#ffffff` | `#1a1614` |
| `tertiary-container` | `#edf2f9` | `#1a2535` |
| `on-tertiary-container` | `#2d4a7a` | `#7da0d0` |
| `error` / `on-error` | `#dc2626` / `#ffffff` | `#f87171` / `#1a1614` |
| `surface`, `background` | `#faf8f5` | `#1a1614` |
| `surface-container-lowest`, `-low`, `surface-container`, `-high` | `#ffffff` | `#242019` |
| `surface-container-highest`, `surface-variant` | `#f5f0eb` | `#2e2822` |
| `on-surface` | `#1a1614` | `#f0ebe3` |
| `on-surface-variant` | `#6b5e54` | `#b8aa9c` |
| `outline` (control edges) | `#847668` | `#a69a8e` |
| `outline-variant` (dividers) | `#e8e0d8` | `#3d3530` |
| `inverse-surface` / `inverse-on-surface` | `#2e2822` / `#f0ebe3` | `#f0ebe3` / `#1a1614` |
| `inverse-primary` | `#e08570` | `#9c432a` |

App tokens for what Material has no role for:

| Token | Light | Dark |
|---|---|---|
| `--app-brand` (splash, `theme-color`) | `#c45d3e` | `#d4735a` |
| `--app-text-subtle` (the third text level) | `#736558` | `#a69a8e` |
| `--app-success` | `#166534` | `#22c55e` |
| `--app-warning` | `#a14a08` | `#f59e0b` |
| `--app-gold` | `#8a6508` | `#daa840` |
| `--app-info` | `#1d4ed8` | `#60a5fa` |
| `--app-border-muted` | `#f0ebe5` | `#332d28` |

Category badges use a 10% mix of their token over the surface.

- `ThemeService` keeps its API and the `.dark` class on `<html>`. CSS maps it: `html` has
  `color-scheme: light`, `html.dark` has `color-scheme: dark`. The pre-paint script in `index.html` stays.
- Fonts: `brand-family` Bricolage Grotesque, `plain-family` DM Sans, JetBrains Mono for code. Same font
  host as today.
- Type scale keeps today's sizes through token overrides: 13, 15 (secondary), 17 (reading), 20, 24, 32,
  36 and 44px. Nothing is smaller than 11px (today's 10px labels grow).
- Shape stays close to today's rather than Material's defaults: buttons 8px (today 6 to 12px), cards
  and dialogs 16px, chips fully rounded.
- Focus ring stays a 2px primary outline.

## Layout and navigation

Breakpoints are Material 3's (600 / 840 / 1200 / 1600), defined once in TypeScript
(`WindowSizeClassService`) and mirrored in one SCSS partial.

```
< 600                      600–839                  >= 840
+--------------------+     +----+-------------+     +--------+-------------------+
| ITAL-IA [region] + (A)   | +  |             |     | ITAL-IA|                   |
+--------------------+     | C  |             |     | region |                   |
|                    |     | I  |   content   |     | + Nuova|      content      |
|      content       |     | S  |             |     | Chat   |                   |
|  [ chat composer ] |     |    |  [composer] |     | Italia…|                   |
+--------------------+     | ⚲☾ |             |     | Salvati|   [ composer ]    |
| Chat  Italia… Salv.|     | (A)|             |     | Profilo|                   |
+--------------------+     +----+-------------+     +--------+-------------------+
```

- **Phone.** Top bar: wordmark, region button, new chat, avatar. The avatar opens a menu with Profilo,
  position, theme and sign out. Bottom bar: the three destinations only.
- **600–839px.** A 96px rail: new chat, the three destinations (icon over label), then region, position,
  theme and profile at the bottom.
- **840px and up.** The 256px sidebar as today.
- Rail and sidebar live in `mat-sidenav` (`mode="side"`). The bottom bar and rail items are small custom
  components on tokens, since Material ships neither.
- Each destination has one label and icon at every width: "Chat", "Italiapedia", "Salvati" (today the
  phone says "Esplora").
- The phone slide-in drawer is removed: nothing opens it today.

## Component mapping

| Today | Becomes |
|---|---|
| Region dropdown and region bottom sheet (two implementations) | One `RegionPicker` (search plus grouped list), in `MatBottomSheet` below 600px and `MatDialog` above. Regions without content stay selectable, labelled "In arrivo", and the chat keeps its "knowledge base in preparation" notice |
| Comune combobox | `MatAutocomplete` in a form field, keeping the accent-insensitive scoring |
| Hand-built toasts (stack of 3, 5 s) | `MatSnackBar` with a custom content component, one at a time. After a bookmark toggle it closes after 5 s, since the bookmark itself undoes it. After removing from the Saved list it stays until used or closed, since "Annulla" is the only way back |
| Saved-item detail (modal or sheet at 768px) | `MatDialog` from 600px, `MatBottomSheet` below. Swipe-down stays, as one small directive shared with the region sheet |
| Saved cards (a button containing buttons) | Outlined `MatCard`: one button covers the content, actions sit beside it |
| Filter pills | `MatChipListbox` |
| Cards (region, place, profile, chat images and maps) | `MatCard` |
| Password forms (login is only the Google button) | Reactive forms with `MatFormField`, `MatError`, button progress spinner |
| Inline "delete account" confirmation | `MatDialog` with `role="alertdialog"`, Cancel first |
| Two chat inputs (phone bar and chat page) | One composer in the chat page. `MobileChatBridgeService` shrinks to a small service for its two other jobs: "new chat" from the navigation, and the question pre-filled by a place page (today visible only on phones; it will show at every width, without sending) |
| Repeated shimmer blocks | One skeleton component, still shimmering, still respecting reduced motion |
| Utility classes | Component SCSS on tokens, plus a small global base reset replacing Tailwind's |
| Lucide icons | Unchanged; `matButtonIcon` inside Material buttons |

`HorizontalScrollDirective` and `OnVisibleDirective` stay. The chat composer stays a custom component
(its pill shape does not fit a Material form field) using `cdkTextareaAutosize`.

## Accessibility and interaction fixes

- Source citations in answers become real buttons, so Enter and Space work.
- Every screen has one `h1` at every width.
- Rich tables get a caption and column scopes.
- Targets are at least 48px, or 44px where only a pointer is used.
- Containers that carry an `aria-label` get a role that supports it.
- Comune search gets a visible or programmatic label.
- Infinite scroll on the Italiapedia region page also gets a "Carica altri" button.
- Visible button text starts the accessible name.
- Scrollbars: today vertical panes hide them. These show a thin scrollbar on mouse devices. Touch
  devices, chip rows (bar on hover) and chat tables (thin bar) stay as today.

## Italian copy

All English leftovers are translated: auth pages and their errors (including messages that come from
Supabase, mapped to Italian), sidebar and tagline, chat input, region sheet, route titles, skip link,
route announcer, breadcrumb label, fallback errors, screen-reader strings, page title, manifest.
`<html lang="it">`. Sentence case, specific verbs, no "per favore" padding.

## Dead code removed along the way

`shared/inline-edit`, unused imports and injections in chatbot and saved, three unused `trackBy` methods,
unused `icon` fields in category and explore models.

## Packages

- Angular 22.3 through `ng update`, adding `@angular/material` and `@angular/cdk`.
- TypeScript 6.0 (not 7: Angular 22 rejects it).
- Unit tests move from Karma and Jasmine (deprecated) to Vitest, all existing specs ported.
- `@lucide/angular`, `@supabase/supabase-js`, `marked` 18 (check its breaking changes against the
  markdown pipe), `@playwright/test`, `tslib`: latest.
- Removed: `tailwindcss`, `@tailwindcss/postcss`, all `karma*` and `jasmine*` packages.
- Node 24 in CI and Docker, `"engines": { "node": "24.x" }` so Vercel matches.
- CI's frontend job also runs the unit tests (it runs none today).
- A `frontend/.dockerignore`, so the Docker build stops copying the host's `node_modules`.

## Order of work

Each step ends with a production build and unit tests passing, and is its own commit or few commits.

1. Capture screenshots of today's app as the reference (see Verification).
2. Packages and Vitest. Tailwind still in place.
3. Theme, global styles, breakpoint service, shared pieces (skeleton, snackbar, region picker).
4. Shell and navigation.
5. Screens: auth, profile and 404, saved, Italiapedia (three pages), chat.
6. Remove Tailwind and dead code, update end-to-end tests, `ITAL-IA/CLAUDE.md` and a new
   `frontend/CHANGELOG.md`.
7. Full verification pass.

Then one pull request to `main`.

## Verification

- **Reference and comparison.** Screenshots of every screen before and after at 390, 700, 1024 and
  1440px, light and dark. A fake Supabase session and mocked `/api/v1` responses make signed-in screens
  renderable without credentials.
- Layout checked on both sides of each breakpoint (599/600, 839/840, 1199/1200, 1599/1600).
- Contrast re-measured for every new pairing with the material-3-angular contrast script.
- Keyboard pass over each screen.
- Unit tests; Playwright specs rewritten to use roles, labels and `data-testid` instead of style classes.
- End-to-end tests that need a real account (`TEST_EMAIL`, `TEST_PASSWORD`) and a running backend are
  run if those are available, and otherwise reported as not run.
- Bundle size compared with today's against the budgets in `angular.json` (500kB warning, 1MB error).
  A budget is raised only with the owner's agreement.
- `vercel.json`'s plain `npm install` and `npm ci --legacy-peer-deps` both succeed, and the Docker image
  builds.

## Left to the builder

File layout and component splits (the chat page needs splitting), exact spacing inside the limits above,
which Material appearance each button uses, how skeletons are parameterised, test structure.

## Follow-up outside this branch

The workspace-level `CLAUDE.md` (outside this repository) lists ITAL-IA as a Tailwind project. Update it
after the merge, with the owner's go-ahead.
