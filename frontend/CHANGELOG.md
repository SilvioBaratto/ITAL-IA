# Changelog

All notable changes to this web app are documented here. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this project uses
[SemVer](https://semver.org/).

## [Unreleased]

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
- The chat, Italiapedia, Saved and Profile share one column, so nothing moves or changes width from
  page to page: 832px wide on large screens, with the same side margins. Profile is centred like the
  others, and a place's description keeps its short lines.
- Citations in chat answers are buttons, so they work from the keyboard.
- One notice at a time, where up to three were stacked: a newer one replaces the one on screen.
- The notice for a removed saved place stays until it is closed, so "Annulla" does not expire.
- A question half typed in the chat is still there after visiting another page, on wide windows too
  and not only on phones.
- Unit tests run on Vitest instead of Karma. Browser tests run without an account or backend,
  except the signed-in ones in `e2e/real/`, which need both.

### Fixed

- The spinner of a busy button, such as "Accedi con Google", turns as a full ring instead of a
  small arc circling its own spot.
- Chat answers are sanitised before they are shown, and cannot use the app's own styles.
- "Annulla" on a removed saved place, pressed after choosing another region, no longer puts the
  place into the new region's list.
- On a region page the keyboard focus is no longer lost after "Vedi tutti", "Filtra" or removing a
  filter: it moves to the chosen category.
- Thin scrollbars show on scrolling pages with a mouse, as the design intends.
- A chat answer whose stream ends early is finished, and server error text never reaches the page.
- A place address can no longer make the app call another API endpoint.
- Account deletion cannot be asked for twice.
- A long answer no longer makes every later question fail; a question holds at most 2000 characters.
- The saved-place filters can be scrolled with the mouse wheel or by dragging.
- A sideways row that no longer overflows, for example after the window is widened, takes clicks
  again if it had been dragged before.
- Place cards on a region page come in as many columns, at most three, as stay readable in the room
  beside the navigation.
- The number of a cited source is set at 11px instead of 10px.
- Words in the brand colour on a tint of it, such as category badges and the number of a cited
  source, have a contrast of at least 4.5:1, and so do the light theme's gold category badges.
- The province beside a comune in the region page's comune list can be read, on the highlighted
  comune too.
- A tap just above or below the text of the chat field reaches it.
- Safari's VoiceOver announces the saved places as a list.

### Removed

- Tailwind CSS.
- Code that nothing used.
