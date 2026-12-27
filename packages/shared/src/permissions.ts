import type { Grant, Role } from './types';
const matrix = {
  'order:create': ['owner', 'manager', 'attendant'],
  'order:status': ['owner', 'manager', 'attendant', 'kitchen'],
  'order:void': ['owner', 'manager'],
  'payment:record': ['owner', 'manager', 'attendant'],
  'payment:refund': ['owner', 'manager'],
  'product:write': ['owner', 'manager'],
  'report:view': ['owner', 'manager'],
  'staff:manage': ['owner'],
  'staff:view': ['owner', 'manager'],
  'staff:grant': ['owner', 'manager'],
  'customer:read': ['owner', 'manager', 'attendant'],
  'customer:write': ['owner', 'manager', 'attendant'],
  'stock:transfer': ['owner', 'manager'],
  'doc:read': ['owner', 'manager'],      // attendants only with the 'invoicing' grant (see canWithGrants)
  'doc:write': ['owner', 'manager'],
  'doc:credit': ['owner', 'manager'],
  'job:read': ['owner', 'manager', 'attendant'],
  'job:write': ['owner', 'manager'],
  'job:status': ['owner', 'manager', 'attendant'],
  'purchase:read': ['owner', 'manager'],
  'purchase:write': ['owner', 'manager'],
  'purchase:pay': ['owner'],
  'expense:write': ['owner', 'manager'],
  'expense:void': ['owner'],
  'doc:void': ['owner', 'manager'],
  'business:write': ['owner'],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof matrix;
export const can = (role: Role, p: Permission) => (matrix[p] as readonly Role[]).includes(role);

/** Permissions an attendant gets from a grant given by management. Voiding, credit notes and refunds are never granted. */
const GRANTED: Record<Grant, readonly Permission[]> = { invoicing: ['doc:read', 'doc:write'] };
export const canWithGrants = (role: Role, grants: readonly Grant[] | undefined, p: Permission) =>
  can(role, p) || (role === 'attendant' && (grants ?? []).some(g => GRANTED[g]?.includes(p)));
