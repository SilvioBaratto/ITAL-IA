import { buildClassifyMessages } from './classify.prompt';

describe('buildClassifyMessages', () => {
  it('matches the ported classification prompt snapshot', () => {
    expect(
      buildClassifyMessages({
        question: 'ristoranti a Udine',
        region: 'Friuli Venezia Giulia',
        recentHistory: '',
      }),
    ).toMatchSnapshot();
  });
});
