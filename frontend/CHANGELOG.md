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
- A button that stops a chat answer while it is being written.
- After signing in, the app opens the page that was first asked for.
- A Google sign-in that is cancelled or refused says so on the login page.

### Changed

- The app loads all your saved places at once, so a bookmark shows as saved wherever the place
  appears and Profile counts them across regions. Saved still lists the selected region, without
  its region filter and count.
- Saving and removing a place read "Salva" and "Rimuovi … dai salvati".
- Links in a chat answer open in a new tab, and pictures or media written into its text are not
  loaded.
- Deleting the account says it removes the account and saved places, and no longer mentions
  conversations, which are never stored.
- The region picker ignores apostrophes, hyphens and extra spaces in a search, and Enter picks the
  only match.
- The new-password screen shows the email of the account being changed.
- Every screen is rebuilt on Angular Material 3, with the ITAL-IA colours and typefaces in light and
  dark.
- Angular 22 and Node.js 24.
- The theme control opens a menu with three choices (as the system, light, dark) instead of
  stepping through them, and names the current one.
- One region picker, a bottom sheet on phones and a dialog on wider windows.
- The chat, Italiapedia, Saved and Profile share one column, so nothing moves or changes width from
  page to page: 832px wide on large screens, with the same side margins. Profile is centred like the
  others, and the text in a card runs its full width.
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
- A sign-out the server cannot take still signs this device out, and a passing network fault no
  longer signs you out.
- Signing out or changing account in another tab is followed in this one, and one account never
  sees another's saved places.
- Sign-in tokens are no longer copied into the address of the login page.
- A chat answer that fails part way is kept, and one that stops arriving is given up after 90
  seconds.
- Sending a question no longer takes the keyboard focus away from the chat field, and reading an
  earlier part of an answer is no longer interrupted by scrolling to the end.
- The chat no longer sends the question to the model twice, or its own error messages as replies.
- The last lines of a chat answer are no longer covered, and error text is readable.
- "Annulla" on a removed saved place brings back the whole place, where it was in the list.
- Removing or loading saved places no longer skips or repeats any.
- Going back from a place returns to the same region page, at the same point.
- Sideways rows of cards and filters no longer stop the page from scrolling under the mouse.
- "Apri in chat" on a place asks about the place's own region.
- A place that no longer exists says so, instead of offering only to try again.
- A removed location filter stays removed.
- "Usa la mia posizione" says when it cannot get a position, and a withdrawn permission stops the
  position from being sent.
- After a new release, opening another page reloads the app instead of doing nothing.
- Pulling down at the top of a chat answer no longer reloads the page on Android.
- The current page is set in bold in the sidebar, so it does not rely on colour alone.
- Page Down and the arrow keys scroll Italiapedia and Saved as soon as they open.
- An expired or already used password link says so, instead of showing the form.
- Profile shows Google for an account that has signed in with it.
- A count of one reads "1 luogo" and not "1 luoghi".
- The keyboard focus stays on the page after a notice closes, and after controls that remove
  themselves.

### Removed

- Tailwind CSS.
- Code that nothing used.
