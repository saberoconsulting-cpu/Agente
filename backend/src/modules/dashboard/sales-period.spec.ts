import { salesPeriod } from './dashboard.service';

describe('sales period of the board', () => {
  const now = new Date('2026-12-20T10:00:00Z');
  it('covers each half of the month or the whole month', () => {
    expect(salesPeriod('q1', now)).toEqual({ key: 'q1', starts_at: '2026-12-01T00:00:00.000Z', ends_at: '2026-12-16T00:00:00.000Z' });
    expect(salesPeriod('q2', now)).toEqual({ key: 'q2', starts_at: '2026-12-16T00:00:00.000Z', ends_at: '2027-01-01T00:00:00.000Z' });
    expect(salesPeriod('month', now)).toEqual({ key: 'month', starts_at: '2026-12-01T00:00:00.000Z', ends_at: '2027-01-01T00:00:00.000Z' });
  });
  it('falls back to the month for anything unknown', () => {
    expect(salesPeriod('x', now).key).toBe('month');
    expect(salesPeriod(undefined, now).key).toBe('month');
    expect(salesPeriod('auto', new Date('2026-12-03T00:00:00Z')).key).toBe('q1');
  });
});
