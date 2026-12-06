import { PlanLimitsService } from './plan-limits.service';

function setup(plan: string, rows: Record<string, { admitted: boolean }>, limit = 2) {
  const db = {
    async query(sql: string, params: unknown[]) {
      if (sql.startsWith('select admitted')) return { rows: rows[String(params[2])] ? [rows[String(params[2])]] : [] };
      if (sql.startsWith('insert into contact_usage')) {
        const used = Object.values(rows).filter(item => item.admitted).length;
        rows[String(params[2])] = { admitted: used < (params[3] as number) };
        return { rows: [rows[String(params[2])]] };
      }
      return { rows: [] };
    },
  };
  const vision = { planPeriod: async () => ({ plan, period: '2026-12' }) };
  return new PlanLimitsService(db as never, vision as never);
}

describe('monthly contact allowance', () => {
  it('attends contacts until the plan allowance is used, then asks to say so once', async () => {
    const rows: Record<string, { admitted: boolean }> = { a: { admitted: true } };
    const service = setup('basic', rows);
    // basic allows 200 contacts: 'a' plus 199 more fill the month
    for (let i = 0; i < 199; i++) rows[`n${i}`] = { admitted: true };
    expect(await service.admit('c', 'a')).toEqual({ status: 'ok', first: false });
    expect(await service.admit('c', 'new1')).toEqual({ status: 'limit', first: true });
    expect(await service.admit('c', 'new1')).toEqual({ status: 'limit', first: false });
    expect(await service.admit('c', 'a')).toEqual({ status: 'ok', first: false });
  });

  it('never limits companies without a plan, and never blocks when the check fails', async () => {
    expect(await setup('none', {}).admit('c', 'x')).toEqual({ status: 'ok' });
    const broken = new PlanLimitsService({ query: async () => { throw new Error('db down'); } } as never, { planPeriod: async () => ({ plan: 'basic', period: 'p' }) } as never);
    expect(await broken.admit('c', 'x')).toEqual({ status: 'ok' });
  });
});
