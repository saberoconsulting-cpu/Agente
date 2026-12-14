/// <reference types="jest" />
import { TikTokCallbackController } from './tiktok-marketing.controller';

describe('TikTok popup callback', () => {
  it('returns the popup to the completion page after saving the authorization', async () => {
    const service = { callback: jest.fn().mockResolvedValue({ companyId: 'empresa-a' }) };
    const response = { redirect: jest.fn(value => value) };
    const controller = new TikTokCallbackController(service as any);
    await expect(controller.callback(response as any, 'auth-code', 'one-time-state')).resolves.toBe('/tiktok/complete?status=connected');
    expect(service.callback).toHaveBeenCalledWith('auth-code', 'one-time-state');
  });

  it('returns an error result without exposing the authorization code', async () => {
    const service = { callback: jest.fn().mockRejectedValue(new Error('invalid')) };
    const response = { redirect: jest.fn(value => value) };
    const controller = new TikTokCallbackController(service as any);
    await expect(controller.callback(response as any, 'secret-code', 'one-time-state')).resolves.toBe('/tiktok/complete?status=error');
    expect(response.redirect).not.toHaveBeenCalledWith(expect.stringContaining('secret-code'));
  });
});
