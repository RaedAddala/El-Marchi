const AN_HOUR = 60 * 60_000;

/** The answer to a sign-up says whether an email address has an account. */
export const SIGN_UPS = { default: { limit: 20, ttl: AN_HOUR } };
/** Requests that send a mail to an address the client chooses. */
export const MAIL_REQUESTS = { default: { limit: 20, ttl: AN_HOUR } };
