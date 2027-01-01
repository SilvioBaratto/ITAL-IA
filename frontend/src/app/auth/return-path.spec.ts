import {
  isAuthErrorReturn,
  rememberReturnPath,
  takeReturnPath,
  withoutSessionFragment,
} from './return-path';

const TOKENS = '#access_token=a&refresh_token=r&token_type=bearer';
const REFUSAL = '/?error=access_denied#error=access_denied&error_description=No';

describe('return path', () => {
  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it.each([
    [`/${TOKENS}`, '/'],
    [`/saved${TOKENS}`, '/saved'],
    ['/italiapedia/veneto?category=Museo#elenco', '/italiapedia/veneto?category=Museo'],
    ['/saved', '/saved'],
    [REFUSAL, REFUSAL],
  ])('withoutSessionFragment turns "%s" into "%s"', (address, safe) => {
    expect(withoutSessionFragment(address)).toBe(safe);
  });

  it.each([
    [REFUSAL, true],
    ['/?error=server_error', true],
    ['/#error=access_denied&error_code=otp_expired', true],
    ['/saved', false],
    ['/saved?errore=1#errore', false],
  ])('isAuthErrorReturn("%s") is %s', (address, refused) => {
    expect(isAuthErrorReturn(address)).toBe(refused);
  });

  const remember = (returnUrl: string | undefined) => rememberReturnPath(returnUrl, vi.fn());
  const take = () => takeReturnPath(vi.fn());

  it('gives a remembered path once', () => {
    remember('/italiapedia/veneto?category=Museo');

    expect(take()).toBe('/italiapedia/veneto?category=Museo');
    expect(take()).toBeNull();
  });

  it('remembers a path without the tokens that came with it', () => {
    remember(`/saved${TOKENS}`);

    expect(take()).toBe('/saved');
  });

  it.each(['//evil.example', '/\\evil.example', 'https://evil.example', 'saved', '', undefined])(
    'forgets the path kept before when asked to remember %s',
    (returnUrl) => {
      remember('/saved');

      remember(returnUrl);

      expect(take()).toBeNull();
    },
  );

  it('keeps the path through an attempt that Google refused', () => {
    remember('/saved');

    remember(REFUSAL);

    expect(take()).toBe('/saved');
  });

  it('refuses another site that was written into storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue('//evil.example');

    expect(take()).toBeNull();
  });

  it('does without when site storage is blocked, and reports why', () => {
    const failure = new DOMException('blocked', 'SecurityError');
    const blocked = () => {
      throw failure;
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    const report = vi.fn();

    expect(() => rememberReturnPath('/saved', report)).not.toThrow();
    expect(takeReturnPath(report)).toBeNull();
    expect(report.mock.calls).toEqual([[failure], [failure]]);
  });
});
