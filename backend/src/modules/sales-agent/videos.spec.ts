/// <reference types="jest" />
import { readVideos, selectVideos, videoPrompt } from './videos';

it('keeps links out of the prompt and rejects unknown or duplicate selections', () => {
  const video = { title: 'Tour', description: 'Vista de la sala y dormitorios', when: 'A pedido', url: 'https://example.org/tour.mp4' };
  const rows = readVideos(JSON.stringify([video]))!;
  expect(videoPrompt(rows)).not.toContain(video.url);
  expect(selectVideos('Hola [[VIDEO:1]][[VIDEO:1]][[VIDEO:99]]', rows)).toEqual({ text: 'Hola', videos: rows });
  expect(readVideos(JSON.stringify([{ ...video, url: 'http://example.org/x.mp4' }]))).toBeNull();
  expect(readVideos('invalid')).toBeNull();
});

it('requires a short description for each new video', () => {
 const base={title:'Tour',url:'https://example.org/tour.mp4',when:'Cuando lo pidan'};
 expect(readVideos(JSON.stringify([base]))?.[0].description).toBe('Tour');
 expect(readVideos(JSON.stringify([{...base,description:'x'.repeat(301)}]))).toBeNull();
 const rows = readVideos(JSON.stringify([{...base,description:'Sala y cocina'}])); expect(videoPrompt(rows!)).toContain('Sala y cocina');
});

it('accepts private uploaded MP4 keys while preserving legacy HTTPS links', () => {
  const uploaded = { id: '00000000-0000-4000-8000-000000000001', title: 'Tour', description: 'Sala y cocina', when: 'Cuando lo pidan', storage_key: 'company-a/agent-videos/00000000-0000-4000-8000-000000000002.mp4' };
  const rows = readVideos(JSON.stringify([uploaded]))!;
  expect(rows[0]).toMatchObject(uploaded);
  expect(readVideos(JSON.stringify([{ ...uploaded, storage_key: 'company-b/agent-videos/00000000-0000-4000-8000-000000000002.mp4' }]))).not.toBeNull();
  expect(readVideos(JSON.stringify([{ ...uploaded, storage_key: '../private.mp4' }]))).toBeNull();
});
