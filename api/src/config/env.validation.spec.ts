/** Validates src/config/env.validation.ts. */
import { validate } from './env.validation';

const VALID_CONFIG: Record<string, string> = {
  DATABASE_URL:
    'postgresql://postgres.ref:pw@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
  SUPABASE_URL: 'https://project.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'publishable-key',
  OPENAI_API_KEY: 'openai-key',
  OPENAI_EMBEDDINGS_MODEL: 'text-embedding-3-large',
  OPENAI_EMBEDDINGS_DIM: '3072',
  QDRANT_URL: 'https://cluster.qdrant.io',
  QDRANT_API_KEY: 'qdrant-key',
  QDRANT_COLLECTION_NAME: 'italia-kb',
  QDRANT_SCORE_THRESHOLD: '0.30',
  QDRANT_SEARCH_LIMIT: '5',
};

function without(config: Record<string, string>, key: string): Record<string, string> {
  const copy = { ...config };
  delete copy[key];
  return copy;
}

describe('envSchema (everything present)', () => {
  it('when every required key is set, then the app keys are returned', () => {
    const validated = validate(VALID_CONFIG);

    expect(validated).toMatchObject({
      SUPABASE_URL: VALID_CONFIG.SUPABASE_URL,
      QDRANT_URL: VALID_CONFIG.QDRANT_URL,
      OPENAI_API_KEY: VALID_CONFIG.OPENAI_API_KEY,
    });
  });
});

describe('envSchema (missing required keys)', () => {
  it.each([
    'SUPABASE_URL',
    'SUPABASE_PUBLISHABLE_KEY',
    'OPENAI_API_KEY',
    'OPENAI_EMBEDDINGS_MODEL',
    'OPENAI_EMBEDDINGS_DIM',
    'QDRANT_URL',
    'QDRANT_API_KEY',
    'QDRANT_COLLECTION_NAME',
    'QDRANT_SCORE_THRESHOLD',
    'QDRANT_SEARCH_LIMIT',
    'DATABASE_URL',
  ])('when %s is absent, then it throws naming the key', (key) => {
    expect(() => validate(without(VALID_CONFIG, key))).toThrow(key);
  });
});

describe('envSchema (blank required text keys)', () => {
  it.each([
    'SUPABASE_PUBLISHABLE_KEY',
    'OPENAI_API_KEY',
    'OPENAI_EMBEDDINGS_MODEL',
    'QDRANT_API_KEY',
    'QDRANT_COLLECTION_NAME',
  ])('when %s is blank, then it throws naming the key', (key) => {
    expect(() => validate({ ...VALID_CONFIG, [key]: '' })).toThrow(key);
  });
});

describe('envSchema (malformed URLs)', () => {
  it.each([
    ['SUPABASE_URL', 'not-a-url'],
    ['SUPABASE_URL', 'ftp://host'],
    ['QDRANT_URL', 'not-a-url'],
    ['QDRANT_URL', 'ftp://host'],
    ['OPENAI_BASE_URL', 'not-a-url'],
    ['OPENAI_BASE_URL', 'ftp://host'],
    ['OLLAMA_BASE_URL', 'not-a-url'],
    ['OLLAMA_BASE_URL', 'ftp://host'],
  ])('when %s is %j, then it throws naming the key', (key, value) => {
    expect(() => validate({ ...VALID_CONFIG, [key]: value })).toThrow(key);
  });
});

describe('envSchema (SUPABASE_URL scheme)', () => {
  it.each([['development'], ['test']])(
    'when NODE_ENV is %s, then a plain http SUPABASE_URL is accepted',
    (nodeEnv) => {
      expect(() =>
        validate({ ...VALID_CONFIG, NODE_ENV: nodeEnv, SUPABASE_URL: 'http://127.0.0.1:54321' }),
      ).not.toThrow();
    },
  );

  it('when NODE_ENV is production and SUPABASE_URL is https, then it is accepted', () => {
    expect(() => validate({ ...VALID_CONFIG, NODE_ENV: 'production' })).not.toThrow();
  });

  it('when NODE_ENV is production and SUPABASE_URL is http, then it throws naming the rule', () => {
    expect(() =>
      validate({
        ...VALID_CONFIG,
        NODE_ENV: 'production',
        SUPABASE_URL: 'http://project.supabase.co',
      }),
    ).toThrow('SUPABASE_URL: SUPABASE_URL must use https');
  });

  it('when NODE_ENV is production and SUPABASE_URL is not a URL, then it still reports SUPABASE_URL cleanly', () => {
    const config = { ...VALID_CONFIG, NODE_ENV: 'production', SUPABASE_URL: 'not-a-url' };

    expect(() => validate(config)).not.toThrow(TypeError);
    expect(() => validate(config)).toThrow(/^Invalid environment variables:/);
    expect(() => validate(config)).toThrow('SUPABASE_URL');
  });
});

describe('envSchema (string contract with untouched consumers)', () => {
  it.each(['OPENAI_EMBEDDINGS_DIM', 'QDRANT_SCORE_THRESHOLD', 'QDRANT_SEARCH_LIMIT'])(
    'when %s is validated, then it is returned exactly as given and stays a string',
    (key) => {
      const validated = validate(VALID_CONFIG) as unknown as Record<string, unknown>;

      expect(validated[key]).toBe(VALID_CONFIG[key]);
      expect(typeof validated[key]).toBe('string');
    },
  );

  it('when QDRANT_SEARCH_LIMIT carries trailing whitespace, then it is accepted', () => {
    expect(() => validate({ ...VALID_CONFIG, QDRANT_SEARCH_LIMIT: '5\n' })).not.toThrow();
  });
});

describe('envSchema (invalid numeric strings)', () => {
  it.each(['OPENAI_EMBEDDINGS_DIM', 'QDRANT_SEARCH_LIMIT'])(
    'when %s is an invalid positive integer, then every bad value throws naming it',
    (key) => {
      for (const value of ['0', '-1', '1.5', 'abc', '0x10', '']) {
        expect(() => validate({ ...VALID_CONFIG, [key]: value })).toThrow(key);
      }
    },
  );

  it('when QDRANT_SCORE_THRESHOLD is an invalid score, then every bad value throws naming it', () => {
    for (const value of ['-0.1', '1.01', 'abc', '0x1', '1e-1', '']) {
      expect(() => validate({ ...VALID_CONFIG, QDRANT_SCORE_THRESHOLD: value })).toThrow(
        'QDRANT_SCORE_THRESHOLD',
      );
    }
  });
});

describe('envSchema (optional keys)', () => {
  it.each([
    'SUPABASE_SERVICE_ROLE_KEY',
    'OPENAI_BASE_URL',
    'OPENAI_CHAT_MODEL',
    'ANTHROPIC_API_KEY',
    'GOOGLE_API_KEY',
    'OLLAMA_BASE_URL',
  ])('when %s is absent or blank, then it is undefined', (key) => {
    expect(
      (validate(without(VALID_CONFIG, key)) as unknown as Record<string, unknown>)[key],
    ).toBeUndefined();
    expect(
      (validate({ ...VALID_CONFIG, [key]: '' }) as unknown as Record<string, unknown>)[key],
    ).toBeUndefined();
  });

  it('when SUPABASE_SERVICE_ROLE_KEY is set, then it is returned', () => {
    const validated = validate({ ...VALID_CONFIG, SUPABASE_SERVICE_ROLE_KEY: 'placeholder' });

    expect(validated.SUPABASE_SERVICE_ROLE_KEY).toBe('placeholder');
  });
});

describe('envSchema (unknown keys)', () => {
  it('when BOUNDARY_API_KEY is present, then it is dropped', () => {
    const validated = validate({ ...VALID_CONFIG, BOUNDARY_API_KEY: 'x' });

    expect(validated).not.toHaveProperty('BOUNDARY_API_KEY');
  });
});

describe('envSchema (no echo)', () => {
  it('when QDRANT_URL is rejected, then the message names the key and never the credential or host', () => {
    const secretUser = 'qdrant-secret-991';
    const secretHost = 'qdrant-secret-host';

    let message = '';
    try {
      validate({ ...VALID_CONFIG, QDRANT_URL: `ftp://user:${secretUser}@${secretHost}` });
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).toContain('QDRANT_URL');
    expect(message).not.toContain(secretUser);
    expect(message).not.toContain(secretHost);
    for (const value of Object.values(VALID_CONFIG)) {
      expect(message).not.toContain(value);
    }
  });
});
