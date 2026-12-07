import { EARLY_STAGES, RetentionService } from './retention.service';

describe('monthly clean-up of stale contacts', () => {
  it('only touches contacts that never advanced and keeps customers', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [{ removed: 2, conversation_ids: ['c1', 'c2'] }] });
    const platform = { mongo: true, request: jest.fn().mockResolvedValue({}) };
    const service = new RetentionService({ query } as never, platform as never);
    expect(await service.purgeStaleContacts('acme')).toBe(2);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("date_trunc('month', now())");
    expect(sql).toContain("t.status = 'booked'");
    expect(sql).toContain('o.stage <> all($2::text[])');
    expect(params).toEqual(['acme', EARLY_STAGES, 300]);
    expect(EARLY_STAGES).not.toContain('ganado');
    expect(EARLY_STAGES).not.toContain('propuesta');
    expect(platform.request).toHaveBeenCalledWith('POST', '/v1/messages/purge', { conversationIds: ['c1', 'c2'] });
  });

  it('runs at most once every few hours per company', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [{ removed: 0, conversation_ids: [] }] });
    const service = new RetentionService({ query } as never, { mongo: false } as never);
    await service.purgeIfDue('acme');
    await service.purgeIfDue('acme');
    expect(query).toHaveBeenCalledTimes(1);
  });
});
