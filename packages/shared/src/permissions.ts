import type { Role } from './types';
const matrix = {
  'order:create': ['owner', 'manager', 'attendant'],
  'order:status': ['owner', 'manager', 'attendant', 'kitchen'],
  'order:void': ['owner', 'manager'],
  'payment:record': ['owner', 'manager', 'attendant'],
  'payment:refund': ['owner', 'manager'],
  'product:write': ['owner', 'manager'],
  'report:view': ['owner', 'manager'],
  'staff:manage': ['owner'],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof matrix;
export const can = (role: Role, p: Permission) => (matrix[p] as readonly Role[]).includes(role);
