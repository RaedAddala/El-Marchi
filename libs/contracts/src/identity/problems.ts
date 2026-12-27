export const IDENTITY_PROBLEM_CODES = {
  /** Wrong email address or wrong password; the API never says which. */
  invalidCredentials: 'invalid_credentials',
  accountDisabled: 'account_disabled',
  emailTaken: 'email_taken',
  mailDisabled: 'mail_disabled',
  emailNotVerified: 'email_not_verified',
  invalidToken: 'invalid_token',
  invalidCode: 'invalid_code',
  challengeExpired: 'challenge_expired',
  twoFactorUnavailable: 'two_factor_unavailable',
  twoFactorRequired: 'two_factor_required',
  ownAccount: 'own_account',
  lastAdmin: 'last_admin',
  /** Their shop is to be handed over first. */
  ownsShop: 'owns_shop',
  invalidTransition: 'invalid_transition',
} as const;
