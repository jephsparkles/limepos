export type JobType = 'delivery' | 'installation' | 'both';
export type JobStatus = 'scheduled' | 'in_progress' | 'done' | 'cancelled';
export interface JobEvent { at: string; by: string; byName: string; status: JobStatus | 'created' | 'edited'; note?: string }
export interface Job {
  id: string; number: string; type: JobType; status: JobStatus;
  customerId: string; customerName: string; customerPhone?: string;
  invoiceId?: string; invoiceNumber?: string; items: string[];
  siteAddress: string; scheduledFor: string; timeSlot?: string;
  assigneeUid?: string; assigneeName?: string; notes?: string; receivedBy?: string;
  history: JobEvent[]; createdAt: string; createdBy: string; completedAt?: string;
}
/** Jobs only move forward. A finished or cancelled job is closed; to redo work, create a new job. */
export const nextJobStatuses = (s: JobStatus): JobStatus[] => s === 'scheduled' ? ['in_progress', 'cancelled'] : s === 'in_progress' ? ['done', 'cancelled'] : [];
export const jobStatusLabel = (s: JobStatus, t: JobType): string =>
  s === 'scheduled' ? 'Scheduled' : s === 'done' ? 'Completed' : s === 'cancelled' ? 'Cancelled' : t === 'delivery' ? 'Out for delivery' : t === 'installation' ? 'Installing' : 'In progress';
export const JOB_TYPES: { id: JobType; label: string }[] = [{ id: 'delivery', label: 'Delivery' }, { id: 'installation', label: 'Installation' }, { id: 'both', label: 'Delivery + installation' }];
export const nextJobNumber = (existing: string[]) => `JOB-${String(existing.reduce((m, x) => Math.max(m, Number(x.replace('JOB-', '')) || 0), 0) + 1).padStart(4, '0')}`;
