# ITAL-IA frontend

Single-page app built with Angular 22 and Angular Material 3. The interface is in Italian. It needs
Node.js 24.

## Development

```bash
npm install --legacy-peer-deps
npm start                                       # http://localhost:4200
```

In development the app calls the API at `http://127.0.0.1:3005/api/v1/`
(`src/environments/environment.ts`); production builds call `/api/v1/`.

## Commands

```bash
npm test -- --watch=false                       # unit tests (Vitest)
npm run build -- --configuration=production     # output in dist/frontend/browser
npm run format                                  # Prettier, over the sources and browser tests
```

## Browser tests

Playwright runs the tests in `e2e/` twice: on a desktop (1280x720) and on a phone (Pixel 5).

```bash
npx playwright install chromium                 # once
npx playwright test
```

The API and Supabase Auth are served from fixtures (`e2e/support/`), so no backend and no account
are needed. Playwright starts the dev server, or uses one that already listens on the port.

The exception is `e2e/real/`: it signs in to a real account and uses the real backend, and is
skipped unless `TEST_EMAIL` and `TEST_PASSWORD` are set. The root `CLAUDE.md` says how to run it.

| Variable    | Effect                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `E2E_PORT`  | Port of the app under test, 4200 by default. Set it when another checkout already serves 4200: its app would be the one tested.             |
| `SHOTS_SET` | A folder name. `e2e/visual.spec.ts` then writes the reference screenshots to `e2e-screenshots/<name>/`; without it those tests are skipped. |

```bash
E2E_PORT=4300 SHOTS_SET=before npx playwright test e2e/visual.spec.ts --project=desktop
```

## Styling

`src/theme.scss` is the only global stylesheet. It defines the Material 3 theme, with its colour
roles and type scale, and uses these partials of `src/styles/`:

| File                 | Holds                                                      |
| -------------------- | ---------------------------------------------------------- |
| `_theme-colors.scss` | the Material colour palettes                               |
| `_app-tokens.scss`   | the `--app-*` tokens for colours Material has no role for  |
| `_base.scss`         | the reset, scrollbars, focus ring and motion               |
| `_breakpoints.scss`  | the window size classes, from 600, 840, 1200 and 1600px    |
| `_chip-row.scss`     | mixins for a row of filter chips, used by component styles |

Component styles live next to their components and read `--mat-sys-*` and `--app-*` tokens.
