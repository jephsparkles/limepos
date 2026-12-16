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
  'staff:view': ['owner', 'manager'],
  'customer:read': ['owner', 'manager', 'attendant'],
  'customer:write': ['owner', 'manager', 'attendant'],
  'stock:transfer': ['owner', 'manager'],
  'doc:read': ['owner', 'manager', 'attendant'],
  'doc:write': ['owner', 'manager', 'attendant'],
  'doc:credit': ['owner', 'manager'],
  'job:read': ['owner', 'manager', 'attendant'],
  'job:write': ['owner', 'manager'],
  'job:status': ['owner', 'manager', 'attendant'],
  'purchase:read': ['owner', 'manager'],
  'purchase:write': ['owner', 'manager'],
  'purchase:pay': ['owner'],
  'doc:void': ['owner', 'manager'],
  'business:write': ['owner'],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof matrix;
export const can = (role: Role, p: Permission) => (matrix[p] as readonly Role[]).includes(role);
