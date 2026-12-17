/** Validates src/config/env.base.ts. */
import { z } from 'zod';
import { baseEnvSchema, blankToUndefined, createEnvValidator, optionalEnv } from './env.base';

const validate = createEnvValidator(baseEnvSchema);

const VALID_BASE = {
  DATABASE_URL: 'postgresql://localhost:5432/test',
};

const MAX_TCP_PORT = 65_535;

describe('validate (required keys)', () => {
  it('when DATABASE_URL is present, then it does not throw', () => {
    expect(() => validate(VALID_BASE)).not.toThrow();
  });

  it.each([[{}], [{ DATABASE_URL: '' }], [{ DATABASE_URL: 'mysql://localhost:3306/test' }]])(
    'when DATABASE_URL is missing or invalid (%j), then it throws naming DATABASE_URL',
    (config) => {
      expect(() => validate(config)).toThrow('DATABASE_URL');
    },
  );

  it('when the config is empty, then the message starts with the descriptive prefix', () => {
    expect(() => validate({})).toThrow('Invalid environment variables:');
  });

  it('when several keys are invalid, then every failing key is named', () => {
    expect(() => validate({ PORT: '0' })).toThrow(/DATABASE_URL.*PORT/);
  });

  it('when a value is rejected, then the message does not repeat it', () => {
    const credential = 'hunter2-secret';
    const host = 'secret-host.example.com';

    let message = '';
    try {
      validate({ DATABASE_URL: `mysql://user:${credential}@${host}/db` });
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).toContain('DATABASE_URL');
    expect(message).not.toContain(credential);
    expect(message).not.toContain(host);
  });
});

describe('validate', () => {
  it('when a Supabase pooler URL has no sslmode, then production accepts it unchanged', () => {
    const poolerUrl =
      'postgresql://postgres.ref:pw@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true';

    expect(validate({ DATABASE_URL: poolerUrl, NODE_ENV: 'production' }).DATABASE_URL).toBe(
      poolerUrl,
    );
  });
});

describe('validate (DIRECT_URL)', () => {
  it.each([[{}], [{ DIRECT_URL: '' }]])(
    'when DIRECT_URL is absent or blank (%j), then it is undefined',
    (extra) => {
      expect(validate({ ...VALID_BASE, ...extra }).DIRECT_URL).toBeUndefined();
    },
  );

  it('when DIRECT_URL is not a Postgres URL, then it throws naming DIRECT_URL', () => {
    expect(() => validate({ ...VALID_BASE, DIRECT_URL: 'mysql://localhost:3306/test' })).toThrow(
      'DIRECT_URL',
    );
  });
});

describe('validate (defaults)', () => {
  it('when only DATABASE_URL is set, then the documented defaults apply', () => {
    expect(validate(VALID_BASE)).toMatchObject({
      PORT: 3005,
      DB_CONNECT_TIMEOUT_MS: 5000,
      DB_QUERY_TIMEOUT_MS: 15000,
      DB_POOL_MAX: 10,
      LOG_LEVEL: 'info',
      TRUST_PROXY_HOPS: 1,
    });
  });

  it('when NODE_ENV is absent, then it is undefined rather than defaulted', () => {
    expect(validate(VALID_BASE).NODE_ENV).toBeUndefined();
  });
});

describe('validate (coercion and pass-through)', () => {
  it('when PORT is a numeric string, then it is coerced to a number', () => {
    expect(validate({ ...VALID_BASE, PORT: '4000' }).PORT).toBe(4000);
  });

  it('when DB_QUERY_TIMEOUT_MS is a numeric string, then it is coerced to a number', () => {
    expect(validate({ ...VALID_BASE, DB_QUERY_TIMEOUT_MS: '2500' }).DB_QUERY_TIMEOUT_MS).toBe(2500);
  });

  it('when an unknown key is present, then it is dropped from the result', () => {
    expect(validate({ ...VALID_BASE, EXTRA_KEY: 'value' })).not.toHaveProperty('EXTRA_KEY');
  });

  it('when CORS_ORIGINS is set, then it comes back verbatim', () => {
    const validated = validate({
      ...VALID_BASE,
      CORS_ORIGINS: 'https://a.example.com, https://b.example.com/',
    });

    expect(validated.CORS_ORIGINS).toBe('https://a.example.com, https://b.example.com/');
  });
});

describe('validate (PORT)', () => {
  it.each([['0'], ['-1'], [String(MAX_TCP_PORT + 1)], ['3.5'], ['abc'], ['']])(
    'when PORT is %j, then it throws naming PORT',
    (port) => {
      expect(() => validate({ ...VALID_BASE, PORT: port })).toThrow('PORT');
    },
  );

  it.each([['1'], [String(MAX_TCP_PORT)]])('when PORT is %j, then it is accepted', (port) => {
    expect(validate({ ...VALID_BASE, PORT: port }).PORT).toBe(Number(port));
  });
});

describe('validate (NODE_ENV)', () => {
  it('when NODE_ENV is not a recognised mode, then it throws naming NODE_ENV', () => {
    expect(() => validate({ ...VALID_BASE, NODE_ENV: 'staging' })).toThrow('NODE_ENV');
  });

  it.each([['development'], ['production'], ['test']])(
    'when NODE_ENV is %j, then it is accepted',
    (nodeEnv) => {
      expect(validate({ ...VALID_BASE, NODE_ENV: nodeEnv }).NODE_ENV).toBe(nodeEnv);
    },
  );

  it('when NODE_ENV is blank, then it is undefined', () => {
    expect(validate({ ...VALID_BASE, NODE_ENV: '' }).NODE_ENV).toBeUndefined();
  });
});

describe('validate (LOG_LEVEL)', () => {
  it('when LOG_LEVEL has surrounding whitespace and mixed case, then it is normalised', () => {
    expect(validate({ ...VALID_BASE, LOG_LEVEL: ' WARN ' }).LOG_LEVEL).toBe('warn');
  });

  it('when LOG_LEVEL is blank, then it defaults to info', () => {
    expect(validate({ ...VALID_BASE, LOG_LEVEL: '' }).LOG_LEVEL).toBe('info');
  });

  it.each([['error,warn,log'], ['verbose']])(
    'when LOG_LEVEL is %j, then it throws naming LOG_LEVEL without echoing the value',
    (value) => {
      expect(() => validate({ ...VALID_BASE, LOG_LEVEL: value })).toThrow('LOG_LEVEL');
      try {
        validate({ ...VALID_BASE, LOG_LEVEL: value });
      } catch (error) {
        expect(error instanceof Error ? error.message : '').not.toContain(value);
      }
    },
  );
});

describe('validate (TRUST_PROXY_HOPS)', () => {
  it.each([
    ['0', 0],
    ['10', 10],
  ])('when TRUST_PROXY_HOPS is %j, then it is accepted as %d', (raw, expected) => {
    expect(validate({ ...VALID_BASE, TRUST_PROXY_HOPS: raw }).TRUST_PROXY_HOPS).toBe(expected);
  });

  it.each([['11'], ['-1'], ['1.5'], ['abc']])(
    'when TRUST_PROXY_HOPS is %j, then it throws naming the key',
    (value) => {
      expect(() => validate({ ...VALID_BASE, TRUST_PROXY_HOPS: value })).toThrow(
        'TRUST_PROXY_HOPS',
      );
    },
  );

  it('when TRUST_PROXY_HOPS is blank, then it defaults to 1', () => {
    expect(validate({ ...VALID_BASE, TRUST_PROXY_HOPS: '' }).TRUST_PROXY_HOPS).toBe(1);
  });
});

describe('validate (API_DOCS_ENABLED)', () => {
  it.each([[{}], [{ API_DOCS_ENABLED: '' }]])(
    'when API_DOCS_ENABLED is absent or blank (%j), then it is undefined',
    (extra) => {
      expect(validate({ ...VALID_BASE, ...extra }).API_DOCS_ENABLED).toBeUndefined();
    },
  );

  it.each([
    ['true', true],
    ['false', false],
  ])('when API_DOCS_ENABLED is %j, then it is %p', (raw, expected) => {
    expect(validate({ ...VALID_BASE, API_DOCS_ENABLED: raw }).API_DOCS_ENABLED).toBe(expected);
  });

  it('when API_DOCS_ENABLED is not a recognised boolean, then it throws', () => {
    expect(() => validate({ ...VALID_BASE, API_DOCS_ENABLED: 'maybe' })).toThrow();
  });
});

describe('validate (DB_* timeouts and pool size)', () => {
  it.each(['DB_CONNECT_TIMEOUT_MS', 'DB_QUERY_TIMEOUT_MS', 'DB_POOL_MAX'])(
    'when %s is not a positive integer, then it throws naming it',
    (key) => {
      expect(() => validate({ ...VALID_BASE, [key]: '0' })).toThrow(key);
      expect(() => validate({ ...VALID_BASE, [key]: '1.5' })).toThrow(key);
      expect(() => validate({ ...VALID_BASE, [key]: 'abc' })).toThrow(key);
    },
  );
});

describe('createEnvValidator', () => {
  it('when an overlay extends the base schema, then its own key is required too', () => {
    const overlayValidate = createEnvValidator(
      baseEnvSchema.extend({ OVERLAY_KEY: z.string().min(1) }),
    );

    expect(() => overlayValidate(VALID_BASE)).toThrow('OVERLAY_KEY');
  });

  it('when an overlay key is present, then base and overlay keys are both returned', () => {
    const overlayValidate = createEnvValidator(
      baseEnvSchema.extend({ OVERLAY_KEY: z.string().min(1) }),
    );

    const validated = overlayValidate({ ...VALID_BASE, OVERLAY_KEY: 'present' });

    expect(validated).toMatchObject({ OVERLAY_KEY: 'present', PORT: 3005 });
  });

  it('when a root-level refine fails, then the issue is reported under the root label', () => {
    const rootCheck = createEnvValidator(
      z.object({}).refine(() => false, { error: 'root rule broken' }),
    );

    expect(() => rootCheck({})).toThrow('(root): root rule broken');
  });
});

describe('blankToUndefined', () => {
  it('when the value is an empty string, then it becomes undefined', () => {
    expect(blankToUndefined('')).toBeUndefined();
  });

  it.each([['value'], [' '], [0], [null]])('when the value is %j, then it is unchanged', (raw) => {
    expect(blankToUndefined(raw)).toBe(raw);
  });
});

describe('optionalEnv', () => {
  const schema = optionalEnv(z.url());

  it('when the key is absent, then it is undefined', () => {
    expect(schema.parse(undefined)).toBeUndefined();
  });

  it('when the key is blank, then it is undefined', () => {
    expect(schema.parse('')).toBeUndefined();
  });

  it('when the key is present but invalid, then it is rejected', () => {
    expect(() => schema.parse('nope')).toThrow();
  });
});
