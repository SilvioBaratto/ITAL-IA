type Translation = [pattern: RegExp, italian: (captured: string) => string];

const TRANSLATIONS: Translation[] = [
  [
    /rate limit|too many requests|for security purposes/i,
    () => 'Troppi tentativi. Riprova tra qualche minuto',
  ],
  [
    /should be different from the old password/i,
    () => 'La nuova password deve essere diversa da quella attuale',
  ],
  [
    /password should be at least (\d+)/i,
    (minimumLength) => `La password deve avere almeno ${minimumLength} caratteri`,
  ],
  [
    /password (is known to be weak|should contain|cannot be longer)/i,
    () => "Password troppo debole o non valida. Scegline un'altra",
  ],
  [/invalid email|unable to validate email/i, () => 'Indirizzo email non valido'],
  [
    // Only words may sit in between, so that "session" and "expired" from two clauses do not pair up.
    /session[\w\s]*(missing|expired)|jwt expired/i,
    () => 'Sessione scaduta. Richiedi un nuovo link',
  ],
];

const UNKNOWN_ERROR = 'Qualcosa è andato storto. Riprova';

/**
 * Turns a Supabase Auth error into the Italian message shown to the user.
 *
 * @param message - the English message Supabase reported
 * @returns the matching Italian message, or a generic one for an unrecognised error so that no
 *   technical detail reaches the screen
 */
export function toItalianAuthError(message: string): string {
  for (const [pattern, italian] of TRANSLATIONS) {
    const match = pattern.exec(message);
    if (match) return italian(match[1]);
  }
  return UNKNOWN_ERROR;
}
