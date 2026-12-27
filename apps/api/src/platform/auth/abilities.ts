import type { Role } from '@el-marchi/contracts';
import { AbilityBuilder, createMongoAbility, type MongoAbility } from '@casl/ability';

export type Action = 'read' | 'create' | 'update' | 'delete';

/** `Account` is the signed-in person's own, `User` anybody's, as staff see it. */
export type Subject = 'Account' | 'User' | 'AuthEvent' | 'Setting' | 'Category' | 'Product';

type Ability = MongoAbility<[Action | 'manage', Subject | 'all']>;

type Rules = (allow: AbilityBuilder<Ability>['can']) => void;

/** There are no rules that forbid: what is not allowed here is refused. */
const RULES: Readonly<Record<Role, Rules>> = {
  admin: (allow) => {
    allow('manage', 'all');
  },
  manager: (allow) => {
    allow('manage', 'Account');
    allow('manage', ['Category', 'Product']);
    allow('read', 'User');
  },
  seller: (allow) => {
    allow('manage', ['Account', 'Product']);
  },
  customer: (allow) => {
    allow('manage', 'Account');
  },
};

export function abilityOf(roles: readonly Role[]): Ability {
  const { can, build } = new AbilityBuilder<Ability>(createMongoAbility);
  for (const role of roles) RULES[role](can);
  return build();
}
