import { describe, it, expect } from 'vitest';
import { nextJobStatuses, jobStatusLabel, nextJobNumber } from './jobs';
describe('jobs', () => {
  it('only moves forward and closed jobs stay closed', () => { expect(nextJobStatuses('scheduled')).toEqual(['in_progress', 'cancelled']); expect(nextJobStatuses('in_progress')).toEqual(['done', 'cancelled']); expect(nextJobStatuses('done')).toEqual([]); expect(nextJobStatuses('cancelled')).toEqual([]); });
  it('labels fit the kind of work', () => { expect(jobStatusLabel('in_progress', 'delivery')).toBe('Out for delivery'); expect(jobStatusLabel('in_progress', 'installation')).toBe('Installing'); });
  it('numbers continue', () => { expect(nextJobNumber([])).toBe('JOB-0001'); expect(nextJobNumber(['JOB-0007', 'JOB-0003'])).toBe('JOB-0008'); });
});
