import { Comune } from '../../models/comune.model';
import { searchComuni } from './comune-search';

const comune = (name: string): Comune => ({
  id: name,
  name,
  province: 'UD',
  regionId: 'friuli-venezia-giulia',
  latitude: 0,
  longitude: 0,
});

const LIST = [
  comune('Udine'),
  comune('Castelvito'),
  comune('San Vito al Tagliamento'),
  comune("Vito d'Asio"),
  comune('Forlì'),
];

const names = (comuni: Comune[]) => comuni.map(({ name }) => name);

describe('searchComuni', () => {
  it('ignores accents, in the names and in what is typed', () => {
    expect(names(searchComuni(LIST, 'forli'))).toEqual(['Forlì']);
    expect(names(searchComuni(LIST, 'ÙDINE'))).toEqual(['Udine']);
  });

  it('ranks a match at the start over one at a word, and that over one inside a word', () => {
    expect(names(searchComuni(LIST, 'vito'))).toEqual([
      "Vito d'Asio",
      'San Vito al Tagliamento',
      'Castelvito',
    ]);
  });

  it('ignores the spaces around what is typed', () => {
    expect(names(searchComuni(LIST, '  udi '))).toEqual(['Udine']);
  });

  it('returns every comune by name when nothing is typed, however many there are', () => {
    expect(names(searchComuni(LIST, ' ', 2))).toEqual([
      'Castelvito',
      'Forlì',
      'San Vito al Tagliamento',
      'Udine',
      "Vito d'Asio",
    ]);
  });

  it('keeps only as many matches as it is asked for, 20 unless told otherwise', () => {
    const many = Array.from({ length: 25 }, (_, index) => comune(`Borgo ${index}`));

    expect(searchComuni(many, 'borgo')).toHaveLength(20);
    expect(searchComuni(many, 'borgo', 3)).toHaveLength(3);
  });

  it('finds nothing for a name no comune has', () => {
    expect(searchComuni(LIST, 'zzz')).toEqual([]);
  });

  it('leaves the list it searches as it was', () => {
    const before = names(LIST);

    searchComuni(LIST, '');

    expect(names(LIST)).toEqual(before);
  });
});
