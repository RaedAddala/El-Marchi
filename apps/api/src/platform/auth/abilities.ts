import type { Role } from '@el-marchi/contracts';
import type { Action, Subject } from '../http/contract.js';

type Rights = Partial<Record<Subject, readonly Action[]>>;

const ALL: readonly Action[] = ['read', 'create', 'update', 'delete'];

const RIGHTS: Readonly<Record<Exclude<Role, 'admin'>, Rights>> = {
  manager: {
    Account: ALL,
    Category: ALL,
    Product: ALL,
    Seller: ALL,
    Shipping: ALL,
    Order: ALL,
    Payment: ALL,
    User: ['read'],
  },
  seller: { Account: ALL, Product: ALL, Shipping: ALL, Order: ALL },
  customer: { Account: ALL },
};

export const isAllowed = (roles: readonly Role[], action: Action, subject: Subject): boolean =>
  roles.some((role) => role === 'admin' || RIGHTS[role][subject]?.includes(action));
