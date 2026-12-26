import { Global, Module } from '@nestjs/common';
import { ClsPluginTransactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterDrizzleOrm } from '@nestjs-cls/transactional-adapter-drizzle-orm';
import { ClsModule } from 'nestjs-cls';
import { ConnectionModule } from './connection.module.js';
import { DATABASE } from './database.js';
import { Db } from './db.js';

@Global()
@Module({
  imports: [
    // The options type is a class, but the library documents passing a plain object.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
    ClsModule.forRoot({
      plugins: [
        new ClsPluginTransactional({
          imports: [ConnectionModule],
          adapter: new TransactionalAdapterDrizzleOrm({ drizzleInstanceToken: DATABASE }),
        }),
      ],
    }),
  ],
  providers: [Db],
  exports: [Db],
})
export class DbModule {}
