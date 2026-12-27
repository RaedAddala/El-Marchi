import type { Role } from '@el-marchi/contracts';
import type { ClientInfo } from './client.js';

export interface AuthenticatedSession {
  readonly sessionId: string;
  readonly userId: string;
  readonly roles: readonly Role[];
  readonly emailVerified: boolean;
  readonly passwordConfirmedAt: Date;
  readonly expiresAt: Date;
  readonly renewedToken?: string;
}

/**
 * The platform knows no module: the identity module implements this, and `app.module.ts` brings
 * the two together.
 */
export abstract class SessionAuthenticator {
  abstract authenticate(
    token: string,
    client: ClientInfo,
  ): Promise<AuthenticatedSession | undefined>;
}
