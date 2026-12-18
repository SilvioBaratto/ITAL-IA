const BYTES_PER_KIBIBYTE = 1_024;
const MAX_REQUEST_BODY_KIBIBYTES = 512;

/**
 * Largest JSON request body the API reads, in bytes.
 *
 * Express stops at 100 kB by default, but a chat request that passes its own validation (a
 * 2,000-character question plus up to 50 history messages of 5,000 characters each) can be larger
 * than that, and would be refused with 413 before validation ran. This limit covers that maximum
 * with room for multi-byte characters, yet stays small enough that a client cannot make the
 * process buffer megabytes per request. Raise it together with the bounds the routes validate,
 * never alone.
 */
export const MAX_REQUEST_BODY_BYTES = MAX_REQUEST_BODY_KIBIBYTES * BYTES_PER_KIBIBYTE;
