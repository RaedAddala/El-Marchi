import { PROBLEM_CODES } from '@el-marchi/contracts';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { isAllowed } from '../../../platform/auth/abilities.js';
import { RECENT_AUTH_MS } from '../../../platform/auth/access.js';
import { clientOf } from '../../../platform/auth/client.js';
import { setCurrentUser, type CurrentUser } from '../../../platform/auth/current-user.js';
import { SessionCookie } from '../../../platform/auth/session-cookie.js';
import { InjectConfig, type Config } from '../../../platform/config/config.js';
import { routeContractOf } from '../../../platform/http/contract.js';
import { ProblemException } from '../../../platform/http/problem.js';
import { SessionsService, type AuthenticatedSession } from './sessions.service.js';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionsService,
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
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    if (access.kind === 'public') {
      const found = access.knowsUser && (await this.find(request, http.getResponse<Response>()));
      if (found) setCurrentUser(request, toUser(found));
      return true;
    }
    const session = await this.find(request, http.getResponse<Response>());
    if (!session) throw new ProblemException(401, PROBLEM_CODES.unauthenticated);
    if (!isAllowed(session.roles, access.action, access.subject)) {
      throw new ProblemException(403, PROBLEM_CODES.forbidden);
    }
    if (recentAuth && Date.now() - session.passwordConfirmedAt.getTime() > RECENT_AUTH_MS) {
      throw new ProblemException(403, PROBLEM_CODES.recentAuthRequired);
    }

    setCurrentUser(request, toUser(session));
    return true;
  }

  private async find(
    request: Request,
    response: Response,
  ): Promise<AuthenticatedSession | undefined> {
    const cookie = new SessionCookie(request, response, this.config);
    const token = cookie.read();
    if (!token) return undefined;

    const session = await this.sessions.authenticate(token, clientOf(request));
    if (!session) {
      cookie.clear();
      return undefined;
    }
    if (session.renewedToken !== undefined) cookie.write(session.renewedToken, session.expiresAt);
    return session;
  }
}

const toUser = (session: AuthenticatedSession): CurrentUser => ({
  id: session.userId,
  roles: session.roles,
  emailVerified: session.emailVerified,
  sessionId: session.sessionId,
});
