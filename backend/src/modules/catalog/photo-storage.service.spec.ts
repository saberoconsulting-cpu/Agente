import { PhotoStorageService } from './photo-storage.service';

const config = (values: Record<string, string>) => ({ get: (key: string) => values[key] }) as never;
const ready = new PhotoStorageService(config({ R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', R2_BUCKET_NAME: 'b' }));

describe('catalog photos in R2', () => {
  it('accepts only keys inside the company\'s own prefix', () => {
    const key = 'tienda-lima/catalogo/0b1c2d3e-aaaa-bbbb-cccc-111122223333.jpg';
    expect(ready.isOwnKey('tienda-lima', key)).toBe(true);
    expect(ready.isOwnKey('otra', key)).toBe(false);
    expect(ready.isOwnKey('tienda-lima', 'tienda-lima/catalogo/../x.jpg')).toBe(false);
    expect(ready.isOwnKey('tienda-lima', 'https://evil.example/a.jpg')).toBe(false);
  });

  it('stays off until the credentials exist', async () => {
    const off = new PhotoStorageService(config({}));
    expect(off.enabled).toBe(false);
    await expect(off.put('t', Buffer.from('x'), 'image/jpeg')).rejects.toThrow();
    expect(await off.link('t/catalogo/a.jpg')).toBeNull();
  });

  it('rejects other file types and oversized photos', async () => {
    await expect(ready.put('t', Buffer.from('x'), 'application/pdf')).rejects.toThrow();
    await expect(ready.put('t', Buffer.alloc(2_000_000), 'image/jpeg')).rejects.toThrow();
  });

  describe('erasing a company', () => {
    const fake = (pages: Array<{ keys: string[]; next?: string }>, errors?: unknown[]) => {
      const sent: Array<{ name: string; input: Record<string, any> }> = [];
      const service = new PhotoStorageService(config({ R2_ACCOUNT_ID: 'acc', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's', R2_BUCKET_NAME: 'b' }));
      let page = 0;
      (service as any).s3 = () => ({ send: async (command: any) => {
        const name = command.constructor.name;
        sent.push({ name, input: command.input });
        if (name === 'ListObjectsV2Command') { const current = pages[page++]; return { Contents: current.keys.map(Key => ({ Key })), IsTruncated: Boolean(current.next), NextContinuationToken: current.next }; }
        return { Errors: errors };
      } });
      return { service, sent };
    };

    it('deletes every page under the company prefix and nothing else', async () => {
      const { service, sent } = fake([{ keys: ['acme/catalogo/a.jpg', 'acme/catalogo/b.png'], next: 't2' }, { keys: ['acme/otro/c.webp'] }]);
      expect(await service.destroyCompany('acme')).toBe(3);
      const lists = sent.filter(item => item.name === 'ListObjectsV2Command');
      expect(lists.map(item => item.input.Prefix)).toEqual(['acme/', 'acme/']);
      expect(lists[1].input.ContinuationToken).toBe('t2');
      expect(sent.filter(item => item.name === 'DeleteObjectsCommand')).toHaveLength(2);
    });

    it('raises when R2 refuses a deletion, so the company is not reported as erased', async () => {
      const { service } = fake([{ keys: ['acme/catalogo/a.jpg'] }], [{ Key: 'acme/catalogo/a.jpg' }]);
      await expect(service.destroyCompany('acme')).rejects.toThrow();
    });

    it('rejects an unsafe id and does nothing when storage is off', async () => {
      await expect(ready.destroyCompany('../x')).rejects.toThrow();
      expect(await new PhotoStorageService(config({})).destroyCompany('acme')).toBe(0);
    });
  });
});
