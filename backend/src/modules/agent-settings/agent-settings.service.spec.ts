/// <reference types="jest" />
import { AgentSettingsService } from './agent-settings.service';
describe('Optional company appointments', () => {
  it('persists an explicit false for the authenticated company', async () => {
    const db = { query: jest.fn().mockResolvedValue({ rows: [{ company_id: 'tienda' }] }) };
    await new AgentSettingsService(db as any).update('tienda', { scheduling_enabled: false });
    expect(db.query.mock.calls[1][1]).toEqual(['tienda', 'scheduling_enabled', 'false', true]);
  });
  it('rejects strings that might accidentally enable appointments', async () => {
    const db = { query: jest.fn() };
    await expect(new AgentSettingsService(db as any).update('tienda', { scheduling_enabled: 'false' as any })).rejects.toThrow('must be boolean');
    expect(db.query).not.toHaveBeenCalled();
  });
});

it('does not expose private video storage keys in agent settings', async () => {
  const db = {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('company_agent_settings')) return { rows: [{ company_id: 'company-a' }] };
      if (sql.includes('negotiation_policies')) return {
        rows: [{ policy_key: 'agent_videos', policy_text: JSON.stringify([{
          id: 'video-a', title: 'Tour', description: 'Sala', when: 'Cuando lo pidan',
          storage_key: 'company-a/agent-videos/00000000-0000-4000-8000-000000000001.mp4',
        }]), active: true }],
      };
      return { rows: [] };
    }),
  };
  const service = new AgentSettingsService(db as any);

  const result = await service.get('company-a');

  expect(result.policies[0].policy_text).toBe('[]');
  expect(JSON.stringify(result)).not.toContain('storage_key');
});
