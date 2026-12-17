/** Validates src/prisma/prisma-ssl.util.ts. */
import { Client } from 'pg';
import { SUPABASE_ROOT_CA_PEM } from '../common/certs/supabase-root-ca';
import { pinnedConnectionOptions, pinnedSslOption, stripSslParameters } from './prisma-ssl.util';

const PINNED = { rejectUnauthorized: true, ca: SUPABASE_ROOT_CA_PEM };
const POOLER = 'postgresql://postgres.ref:p%40ss@aws-1-eu-west-1.pooler.supabase.com:6543/postgres';

function effectiveSsl(url: string): unknown {
  const client = new Client(pinnedConnectionOptions(url)) as unknown as {
    connectionParameters: { ssl: unknown };
  };
  return client.connectionParameters.ssl;
}

describe('stripSslParameters', () => {
  it('when every TLS parameter is present, then they are all removed and the rest is kept', () => {
    const url =
      `${POOLER}?pgbouncer=true&ssl=true&sslmode=require&sslrootcert=/ca.pem&sslcert=/c.pem` +
      `&sslkey=/k.pem&sslnegotiation=direct&uselibpqcompat=true&schema=public`;

    expect(stripSslParameters(url)).toBe(`${POOLER}?pgbouncer=true&schema=public`);
  });

  it('when the URL carries only a TLS parameter, then no query string is left behind', () => {
    expect(stripSslParameters(`${POOLER}?sslmode=verify-full`)).toBe(POOLER);
  });

  it('when a TLS parameter is repeated, then every occurrence is removed', () => {
    expect(stripSslParameters(`${POOLER}?sslmode=require&sslmode=disable`)).toBe(POOLER);
  });

  it('when the URL has no TLS parameters, then it is returned exactly as given', () => {
    const url = `${POOLER}?pgbouncer=true&options=-c%20search_path%3Dpublic`;

    expect(stripSslParameters(url)).toBe(url);
  });

  it('when the value cannot be parsed as a URL, then it throws instead of passing it through', () => {
    expect(() => stripSslParameters('not-a-url')).toThrow(/could not be parsed/);
  });
});

describe('pinnedSslOption', () => {
  it('returns the pinned CA with certificate verification on', () => {
    expect(pinnedSslOption()).toEqual(PINNED);
  });
});

describe('the ssl setting node-postgres actually ends up with', () => {
  it.each([
    ['pgbouncer=true'],
    ['sslmode=require'],
    ['sslmode=verify-full'],
    ['sslmode=disable'],
    ['sslmode=require&uselibpqcompat=true'],
    ['ssl=0'],
    ['ssl=true'],
    ['ssl=no-verify'],
    ['sslnegotiation=direct'],
  ])('when the URL carries %s, then the client still uses the pinned CA', (query) => {
    expect(effectiveSsl(`${POOLER}?${query}`)).toEqual(PINNED);
  });

  it('when sslrootcert points at a file that does not exist, then construction does not throw', () => {
    const url = `${POOLER}?sslrootcert=/nonexistent/ca.pem`;

    expect(() => effectiveSsl(url)).not.toThrow();
    expect(effectiveSsl(url)).toEqual(PINNED);
  });

  it('when the URL asks for TLS, then node-postgres prints no security warning', () => {
    const warning = jest.spyOn(process, 'emitWarning').mockImplementation();

    effectiveSsl(`${POOLER}?sslmode=require`);

    expect(warning).not.toHaveBeenCalled();
    warning.mockRestore();
  });

  it('control: passing the pinned option directly alongside sslmode=require does not survive', () => {
    const client = new Client({
      connectionString: `${POOLER}?sslmode=require`,
      ssl: PINNED,
    }) as unknown as { connectionParameters: { ssl: unknown } };

    expect(client.connectionParameters.ssl).not.toEqual(PINNED);
  });
});
