import { SUPABASE_ROOT_CA_PEM } from '../common/certs/supabase-root-ca';

/** The `ssl` option this repository ever builds for node-postgres (which itself accepts the wider
 * `boolean | ConnectionOptions`). The literal `true` means no code typed with it can switch
 * verification off — it is either the pinned CA or absent. */
export type PgSslOption = { rejectUnauthorized: true; ca: string } | undefined;

/** {@link PgSslOption} narrowed to the one value this module ever produces. */
export type PinnedSslOption = NonNullable<PgSslOption>;

/** The node-postgres connection fields every client in this repo is built from. */
export interface PinnedConnectionOptions {
  connectionString: string;
  ssl: PinnedSslOption;
}

/**
 * URL query parameters that let node-postgres override or replace the `ssl` option given in
 * code, because it merges whatever it parses from the connection string over that option:
 *
 * - `sslmode`, `sslcert`, `sslkey`, `sslrootcert` reset `ssl` to `{}`, dropping the pinned CA;
 *   `sslrootcert`, `sslcert` and `sslkey` additionally make pg read a file from the given path.
 * - `uselibpqcompat=true` and `ssl=no-verify` turn certificate verification off.
 * - `ssl=0` and `sslmode=disable` turn TLS off entirely.
 * - `ssl=1` and `sslnegotiation=direct` replace the option with plain `true`, i.e. Node's own
 *   trust store, which does not contain the Supabase root.
 */
const SSL_URL_PARAMETERS = [
  'ssl',
  'sslmode',
  'sslcert',
  'sslkey',
  'sslrootcert',
  'sslnegotiation',
  'uselibpqcompat',
] as const;

/**
 * Builds the `ssl` option every Postgres client in this repo uses: the pinned Supabase root CA,
 * verified.
 *
 * @returns An option with `rejectUnauthorized: true` and the vendored CA.
 */
export function pinnedSslOption(): PinnedSslOption {
  return { rejectUnauthorized: true, ca: SUPABASE_ROOT_CA_PEM };
}

/**
 * Removes every {@link SSL_URL_PARAMETERS} occurrence from a Postgres connection URL, so none of
 * them can later override the pinned `ssl` option passed alongside it.
 *
 * @param databaseUrl - A `postgres(ql)://` connection string.
 * @returns The URL without TLS query parameters.
 * @throws Error if `databaseUrl` cannot be parsed as a URL. node-postgres parses more leniently
 *   than the WHATWG `URL` constructor (it retries against a dummy base), so a value this function
 *   rejects could still reach node-postgres carrying an unstripped TLS parameter; refusing it here
 *   is safer than passing it through unexamined.
 */
export function stripSslParameters(databaseUrl: string): string {
  const url = parseUrl(databaseUrl);
  if (url === null) {
    throw new Error('Database connection string could not be parsed as a URL');
  }
  // Rebuilding re-encodes the whole query (%20 becomes +), so a URL without TLS parameters is
  // returned exactly as given.
  if (!SSL_URL_PARAMETERS.some((parameter) => url.searchParams.has(parameter))) {
    return databaseUrl;
  }
  for (const parameter of SSL_URL_PARAMETERS) {
    url.searchParams.delete(parameter);
  }
  return url.toString();
}

/**
 * Builds the connection options every Postgres client in this repo is constructed from: the URL
 * stripped of any parameter that could override TLS, paired with the pinned CA.
 *
 * @param databaseUrl - A Postgres connection string, with or without TLS query parameters.
 * @returns The connection string and the pinned `ssl` option, ready for `new PrismaPg(...)` or
 *   `new Client(...)`.
 */
export function pinnedConnectionOptions(databaseUrl: string): PinnedConnectionOptions {
  return { connectionString: stripSslParameters(databaseUrl), ssl: pinnedSslOption() };
}

function parseUrl(databaseUrl: string): URL | null {
  try {
    return new URL(databaseUrl);
  } catch {
    return null;
  }
}
