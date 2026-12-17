import { buildClassifyMessages } from './classify.prompt';

describe('buildClassifyMessages', () => {
  it('matches the ported classification prompt snapshot', () => {
    expect(
      buildClassifyMessages({
        question: 'ristoranti a Udine',
        region: 'Friuli Venezia Giulia',
        recentHistory: [],
      }),
    ).toMatchSnapshot();
  });

  it('renders each history entry as its own role-tagged message, not concatenated into the system string', () => {
    const messages = buildClassifyMessages({
      question: 'e a Udine?',
      region: 'Friuli Venezia Giulia',
      recentHistory: [
        'user: dove mangiare a Trieste?',
        'assistant: Ti consiglio il Caffè degli Specchi.',
      ],
    });

    expect(messages).toEqual([
      expect.arrayContaining(['system']),
      ['human', 'dove mangiare a Trieste?'],
      ['ai', 'Ti consiglio il Caffè degli Specchi.'],
      ['user', 'e a Udine?'],
    ]);
    const [, systemPrompt] = messages[0] as [string, string];
    expect(systemPrompt).not.toContain('dove mangiare a Trieste?');
    expect(systemPrompt).not.toContain('Caffè degli Specchi');
  });

  it('carries an unrecognized history entry as its own human message instead of dropping it', () => {
    const messages = buildClassifyMessages({
      question: 'q',
      region: 'Friuli Venezia Giulia',
      recentHistory: ['not a role-prefixed entry'],
    });

    expect(messages[1]).toEqual([
      'human',
      '[Cronologia, turno non riconosciuto] not a role-prefixed entry',
    ]);
  });
});
