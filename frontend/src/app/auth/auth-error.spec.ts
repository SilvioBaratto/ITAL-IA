import { toItalianAuthError } from './auth-error';

describe('toItalianAuthError', () => {
  it.each([
    ['Email rate limit exceeded', 'Troppi tentativi. Riprova tra qualche minuto'],
    ['Too many requests', 'Troppi tentativi. Riprova tra qualche minuto'],
    [
      'For security purposes, you can only request this after 49 seconds.',
      'Troppi tentativi. Riprova tra qualche minuto',
    ],
    [
      'New password should be different from the old password.',
      'La nuova password deve essere diversa da quella attuale',
    ],
    ['Password should be at least 8 characters.', 'La password deve avere almeno 8 caratteri'],
    [
      'Password is known to be weak and easy to guess, please choose a different one.',
      "Password troppo debole o non valida. Scegline un'altra",
    ],
    [
      'Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyz, 0123456789',
      "Password troppo debole o non valida. Scegline un'altra",
    ],
    [
      'Password cannot be longer than 72 characters',
      "Password troppo debole o non valida. Scegline un'altra",
    ],
    ['Invalid email', 'Indirizzo email non valido'],
    ['Unable to validate email address: invalid format', 'Indirizzo email non valido'],
    ['Auth session missing!', 'Sessione scaduta. Richiedi un nuovo link'],
    ['Session expired', 'Sessione scaduta. Richiedi un nuovo link'],
    ['Session has expired', 'Sessione scaduta. Richiedi un nuovo link'],
    ['Your session has been expired', 'Sessione scaduta. Richiedi un nuovo link'],
    ['Session is missing', 'Sessione scaduta. Richiedi un nuovo link'],
    ['JWT expired', 'Sessione scaduta. Richiedi un nuovo link'],
    ['Database error saving new user', 'Qualcosa è andato storto. Riprova'],
    ['', 'Qualcosa è andato storto. Riprova'],
  ])('translates "%s"', (message, italian) => {
    expect(toItalianAuthError(message)).toBe(italian);
  });
});
