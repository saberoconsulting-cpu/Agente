/// <reference types="jest" />
import { AgentVideosService } from './agent-videos.service';

describe('AgentVideosService', () => {
  function box(type: string, payload: Buffer) {
    const header = Buffer.alloc(8);
    header.writeUInt32BE(payload.length + header.length);
    header.write(type, 4, 'ascii');
    return Buffer.concat([header, payload]);
  }
  const mp4File = (seconds = 30) => {
    const header = Buffer.alloc(20);
    header.writeUInt32BE(1000, 12);
    header.writeUInt32BE(seconds * 1000, 16);
    return { buffer: Buffer.concat([box('ftyp', Buffer.from('isom0000')), box('moov', box('mvhd', header))]), mimetype: 'video/mp4' };
  };
  const mp4 = mp4File();
  const validUpload = { title: 'Recorrido', description: 'Sala y cocina', when: 'Cuando lo pidan' };

  function setup(initial: unknown[] = []) {
    let rows = initial;
    const db = {
      tenantLock: jest.fn(async (_company: string, _key: string, work: () => Promise<unknown>) => work()),
      query: jest.fn(async (sql: string, params: unknown[] = []) => {
        if (sql.includes('select policy_text')) {
          return rows.length
            ? { rows: [{ policy_text: JSON.stringify(rows), active: true }] }
            : { rows: [] };
        }
        if (sql.includes('insert into negotiation_policies')) rows = JSON.parse(String(params[1]));
        return { rows: [] };
      }),
    };
    const storage = {
      isOwnKey: jest.fn((_company: string, key: unknown) => typeof key === 'string' && key.startsWith('company-a/agent-videos/')),
      put: jest.fn().mockResolvedValue('company-a/agent-videos/00000000-0000-4000-8000-000000000001.mp4'),
      read: jest.fn(),
      previewUrl: jest.fn().mockResolvedValue('https://r2.example/video?signature=temporary'),
      remove: jest.fn(),
    };
    return { service: new AgentVideosService(db as any, storage as any), db, storage };
  }

  it('stores a video with its metadata and returns no private storage key', async () => {
    const { service, storage } = setup();
    const result = await service.upload('company-a', validUpload, mp4);
    expect(result.videos).toHaveLength(1);
    expect(result.videos[0]).toMatchObject({ title: 'Recorrido', description: 'Sala y cocina', when: 'Cuando lo pidan', uploaded: true });
    expect(result.videos[0]).not.toHaveProperty('storage_key');
    expect(storage.put).toHaveBeenCalledWith('company-a', mp4);
  });

  it('rejects a video longer than 90 seconds before storing it', async () => {
    const { service, storage } = setup();
    await expect(service.upload('company-a', validUpload, mp4File(91))).rejects.toThrow('1 minuto y 30 segundos');
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('accepts a video that is exactly 90 seconds', async () => {
    const { service, storage } = setup();
    await service.upload('company-a', validUpload, mp4File(90));
    expect(storage.put).toHaveBeenCalledTimes(1);
  });

  it('returns a short-lived preview URL without exposing the private storage key', async () => {
    const { service } = setup([{
      id: 'video-a', title: 'Tour', description: 'Descripción', when: 'Cuando lo pidan',
      storage_key: 'company-a/agent-videos/00000000-0000-4000-8000-000000000001.mp4',
    }]);
    const result = await service.list('company-a');
    expect(result.videos[0]).toMatchObject({ uploaded: true, preview_url: 'https://r2.example/video?signature=temporary' });
    expect(result.videos[0]).not.toHaveProperty('storage_key');
  });

  it('blocks a fifth video before writing to storage', async () => {
    const initial = Array.from({ length: 4 }, (_, index) => ({
      title: `Tour ${index}`, description: 'Descripción', when: 'Cuando lo pidan', url: `https://example.org/${index}.mp4`,
    }));
    const { service, storage } = setup(initial);
    await expect(service.upload('company-a', validUpload, mp4)).rejects.toThrow('hasta 4');
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('rejects a saved key that belongs to another company', async () => {
    const { service, storage } = setup([{
      id: 'video-a', title: 'Tour', description: 'Descripción', when: 'Cuando lo pidan',
      storage_key: 'company-b/agent-videos/00000000-0000-4000-8000-000000000001.mp4',
    }]);
    storage.isOwnKey.mockReturnValue(false);
    await expect(service.list('company-a')).rejects.toThrow('no pertenece');
  });
});
