# Changelog

All notable changes to this web app are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this project uses
[SemVer](https://semver.org/).

## [1.0.0] - 2026-12-23

The move to Angular Material 3.

### Added

- Italian throughout: the page declares `lang="it"`, with an Italian title and web app manifest.
- Navigation that follows the window: a top and bottom bar on phones, a rail from 600px and a
  sidebar from 840px.
- With a mouse, rows and code blocks that scroll sideways show a thin scrollbar while they
  overflow.
- `npm run format` (Prettier).

### Changed

- Every screen is rebuilt on Angular Material 3, with the ITAL-IA colours and typefaces in light and
  dark.
- Angular 22 and Node.js 24.
- The theme control opens a menu with three choices (as the system, light, dark) instead of
  stepping through them, and names the current one.
- One region picker, a bottom sheet on phones and a dialog on wider windows.
- Citations in chat answers are buttons, so they work from the keyboard.
- Unit tests run on Vitest instead of Karma. The browser tests need no account or backend.

### Fixed

- Chat answers are sanitised before they are shown.
- Thin scrollbars show on scrolling pages with a mouse, as the design intends.
- A chat answer whose stream ends early is finished, and server error text never reaches the page.
- A place address can no longer make the app call another API endpoint.
- Account deletion cannot be asked for twice.
- A long answer no longer makes every later question fail; a question holds at most 2000 characters.
- Sideways rows no longer grow under the pointer, and the saved-place filters can be scrolled with
  the mouse wheel or by dragging.
- A sideways row that no longer overflows, for example after the window is widened, takes clicks
  again if it had been dragged before.

### Removed

- Tailwind CSS.
- Code that nothing used, including email and password sign-in and sign-up, which no screen offered.
