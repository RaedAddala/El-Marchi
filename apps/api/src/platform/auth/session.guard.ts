import { PROBLEM_CODES } from '@el-marchi/contracts';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { InjectConfig, type Config } from '../config/config.js';
import { routeContractOf } from '../http/contract.js';
import { ProblemException } from '../http/problem.js';
import { abilityOf } from './abilities.js';
import { RECENT_AUTH_MS } from './access.js';
import { clientOf } from './client.js';
import { setCurrentUser } from './current-user.js';
import { SessionAuthenticator, type AuthenticatedSession } from './session.authenticator.js';
import { SessionCookie } from './session-cookie.js';

/** A route that declared nothing is refused to everybody. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionAuthenticator,
    @InjectConfig() private readonly config: Config,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(SessionGuard.name);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { access, recentAuth } = routeContractOf(context.getHandler());
    if (!access) {
      const route = `${context.getClass().name}.${context.getHandler().name}`;
      this.logger.error({ route }, 'A route says neither @Public nor @Require; it is refused');
      throw new ProblemException(403, PROBLEM_CODES.forbidden);
    }
    if (access.kind === 'public') return true;

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const session = await this.signedIn(request, http.getResponse<Response>());
    if (!abilityOf(session.roles).can(access.action, access.subject)) {
      throw new ProblemException(403, PROBLEM_CODES.forbidden);
    }
    if (recentAuth && Date.now() - session.passwordConfirmedAt.getTime() > RECENT_AUTH_MS) {
      throw new ProblemException(403, PROBLEM_CODES.recentAuthRequired);
    }

    setCurrentUser(request, {
      id: session.userId,
      roles: session.roles,
      emailVerified: session.emailVerified,
      sessionId: session.sessionId,
    });
    return true;
  }

  private async signedIn(request: Request, response: Response): Promise<AuthenticatedSession> {
    const cookie = new SessionCookie(request, response, this.config);
    const token = cookie.read();
    if (!token) throw new ProblemException(401, PROBLEM_CODES.unauthenticated);

    const session = await this.sessions.authenticate(token, clientOf(request));
    if (!session) {
      cookie.clear();
      throw new ProblemException(401, PROBLEM_CODES.unauthenticated);
    }
    if (session.renewedToken !== undefined) cookie.write(session.renewedToken, session.expiresAt);
    return session;
  }
}
