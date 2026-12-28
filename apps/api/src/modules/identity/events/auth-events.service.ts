import type {
  Activity,
  AuthEvent,
  AuthEventType,
  ListAuthEventsQuery,
  Page,
  PageQuery,
} from '@el-marchi/contracts';
import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../../platform/auth/client.js';
import { Db } from '../../../platform/db/db.js';
import { toPage } from '../../../platform/db/listing.js';
import { insertAuthEvent, selectAuthEvents } from './auth-events.queries.js';

type AuthEventRow = Awaited<ReturnType<typeof selectAuthEvents>>['rows'][number];

interface NewAuthEvent {
  readonly type: AuthEventType;
  readonly userId: string | null;
  readonly actorId?: string;
  readonly client: ClientInfo;
}

const toActivity = (row: AuthEventRow): Activity => ({
  id: row.id,
  type: row.type,
  address: row.ip,
  userAgent: row.userAgent,
  createdAt: row.createdAt.toISOString(),
});

@Injectable()
export class AuthEventsService {
  constructor(private readonly db: Db) {}

  async record(event: NewAuthEvent): Promise<void> {
    await insertAuthEvent(this.db.tx, {
      type: event.type,
      userId: event.userId,
      actorId: event.actorId ?? null,
      ip: event.client.address,
      userAgent: event.client.userAgent,
    });
  }

  async activityOf(userId: string, query: PageQuery): Promise<Page<Activity>> {
    const { rows, total } = await selectAuthEvents(this.db.tx, {
      ...query,
      userId,
      sort: 'created_at',
      order: 'desc',
    });
    return toPage(rows.map(toActivity), { total }, query);
  }

  async list(query: ListAuthEventsQuery): Promise<Page<AuthEvent>> {
    const { rows, total } = await selectAuthEvents(this.db.tx, query);
    return toPage(
      rows.map((row) => ({ ...toActivity(row), user: row.user, actor: row.actor })),
      { total },
      query,
    );
  }
}
