/// <reference types="jest" />
import { parseEchoes, parseHistory, parseStateSync } from './whatsapp-coexistence.parsers';

const meta = { display_phone_number: '51999000111', phone_number_id: 'PH1' };

describe('coexistence payload parsing', () => {
  it('reads echoes sent from the phone and normalizes the customer number ("+" or not)', () => {
    const echoes = parseEchoes({ metadata: meta, message_echoes: [
      { id: 'wamid.1', to: '+51 987 654 321', timestamp: '1700000000', type: 'text', text: { body: 'Hola' } },
      { id: 'wamid.2', to: '51987654321', type: 'image', image: { id: 'm1', caption: 'foto', mime_type: 'image/jpeg' } },
    ] });
    expect(echoes).toHaveLength(2);
    expect(echoes[0]).toMatchObject({ kind: 'message', message: { contactPhone: '51987654321', direction: 'outbound', text: 'Hola' } });
    expect(echoes[1]).toMatchObject({ kind: 'message', message: { text: 'foto', attachment: { id: 'm1', kind: 'image' } } });
  });
  it('recognises edits and deletions of earlier messages', () => {
    const echoes = parseEchoes({ metadata: meta, message_echoes: [
      { id: 'e1', type: 'revoke', revoke: { original_message_id: 'wamid.1' } },
      { id: 'e2', type: 'edit', edit: { original_message_id: 'wamid.2', message: { type: 'text', text: { body: 'corregido' } } } },
    ] });
    expect(echoes).toEqual([{ kind: 'revoke', originalId: 'wamid.1' }, { kind: 'edit', originalId: 'wamid.2', text: 'corregido' }]);
  });
  it('skips echoes without a phone number to attach the chat to', () => {
    expect(parseEchoes({ message_echoes: [{ id: 'x', type: 'text', text: { body: 'a' } }] })).toEqual([]);
  });
  it('splits history into inbound and outbound using the business number, with progress', () => {
    const parsed = parseHistory({ history: [{ metadata: { phase: 1, chunk_order: 1, progress: 40 }, threads: [{ id: '51987654321', messages: [
      { id: 'h1', from: '51999000111', timestamp: '1690000000', type: 'text', text: { body: 'saliente' } },
      { id: 'h2', from: '51987654321', timestamp: '1690000100', type: 'text', text: { body: 'entrante' } },
      { id: 'h3', from: '51987654321', type: 'media_placeholder' },
    ] }] }] }, '+51 999 000 111');
    expect(parsed).toMatchObject({ declined: false, progress: 40, phase: 1 });
    expect(parsed.messages.map(m => [m.id, m.direction])).toEqual([['h1', 'outbound'], ['h2', 'inbound'], ['h3', 'inbound']]);
    expect(parsed.messages[2].text).toBe('[Archivo multimedia]');
  });
  it('detects that the business declined to share history (error 2593109)', () => {
    expect(parseHistory({ history: [{ errors: [{ code: 2593109 }] }] }, '1').declined).toBe(true);
  });
  it('reads contact add/remove events', () => {
    expect(parseStateSync({ state_sync: [
      { type: 'contact', action: 'add', contact: { full_name: 'Pablo Morales', phone_number: '16505551234' } },
      { type: 'contact', action: 'remove', contact: { phone_number: '16505559999' } },
    ] })).toEqual([{ phone: '16505551234', name: 'Pablo Morales', action: 'add' }, { phone: '16505559999', name: null, action: 'remove' }]);
  });
});

