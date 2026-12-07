import { normalizePhone } from './whatsapp-conversation';

type Raw = Record<string, any>;

export type ParsedMessage = {
  id: string;
  /** The customer's phone (digits). */
  contactPhone: string;
  direction: 'inbound' | 'outbound';
  type: string;
  text: string | null;
  timestamp?: Date;
  attachment?: { id: string; kind: string; mime_type?: string; filename?: string };
  raw: unknown;
};

export type ParsedEcho =
  | { kind: 'message'; message: ParsedMessage }
  | { kind: 'revoke'; originalId: string }
  | { kind: 'edit'; originalId: string; text: string | null };

const MEDIA = ['image', 'video', 'document', 'audio', 'sticker'];

function toDate(value: unknown) {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : undefined;
}

function textOf(item: Raw): string | null {
  const type = String(item.type || '');
  if (typeof item.text?.body === 'string') return item.text.body;
  const caption = item[type]?.caption;
  return typeof caption === 'string' ? caption : null;
}

function attachmentOf(item: Raw) {
  const type = String(item.type || '');
  const media = MEDIA.includes(type) ? item[type] : undefined;
  return media?.id ? { id: String(media.id), kind: type, mime_type: media.mime_type, filename: media.filename } : undefined;
}

/** smb_message_echoes: messages the business sent from the WhatsApp Business app or a linked device. */
export function parseEchoes(value: Raw): ParsedEcho[] {
  const result: ParsedEcho[] = [];
  for (const item of Array.isArray(value?.message_echoes) ? value.message_echoes : []) {
    if (typeof item?.id !== 'string') continue;
    if (item.type === 'revoke' && typeof item.revoke?.original_message_id === 'string') {
      result.push({ kind: 'revoke', originalId: item.revoke.original_message_id });
    } else if (item.type === 'edit' && typeof item.edit?.original_message_id === 'string') {
      result.push({ kind: 'edit', originalId: item.edit.original_message_id, text: textOf(item.edit.message || {}) });
    } else {
      const contactPhone = normalizePhone(item.to) || normalizePhone(value?.contacts?.[0]?.wa_id);
      if (!contactPhone) continue; // BSUID-only contact: no phone to attach the chat to
      result.push({ kind: 'message', message: {
        id: item.id, contactPhone, direction: 'outbound', type: String(item.type || 'unknown'),
        text: textOf(item), timestamp: toDate(item.timestamp), attachment: attachmentOf(item), raw: item,
      } });
    }
  }
  return result;
}

export type ParsedHistory = {
  progress?: number;
  phase?: number;
  declined: boolean;
  messages: ParsedMessage[];
};

/** history: chat history chunks (up to 180 days), or the "business declined sharing" error 2593109. */
export function parseHistory(value: Raw, businessPhone: string): ParsedHistory {
  const out: ParsedHistory = { declined: false, messages: [] };
  const own = normalizePhone(businessPhone);
  for (const chunk of Array.isArray(value?.history) ? value.history : []) {
    if ((chunk.errors || []).some((error: Raw) => Number(error?.code) === 2593109)) out.declined = true;
    const meta = chunk.metadata || {};
    if (Number.isFinite(Number(meta.progress))) out.progress = Math.max(out.progress ?? 0, Number(meta.progress));
    if (Number.isFinite(Number(meta.phase))) out.phase = Math.max(out.phase ?? 0, Number(meta.phase));
    for (const thread of chunk.threads || []) {
      const contactPhone = normalizePhone(thread?.id);
      if (!contactPhone) continue;
      for (const item of thread.messages || []) {
        if (typeof item?.id !== 'string') continue;
        const outbound = own ? normalizePhone(item.from) === own : normalizePhone(item.from) !== contactPhone;
        const placeholder = item.type === 'media_placeholder';
        out.messages.push({
          id: item.id, contactPhone, direction: outbound ? 'outbound' : 'inbound',
          type: String(item.type || 'unknown'), text: placeholder ? '[Archivo multimedia]' : textOf(item),
          timestamp: toDate(item.timestamp), attachment: attachmentOf(item), raw: item,
        });
      }
    }
  }
  return out;
}

export type ParsedContact = { phone: string; name: string | null; action: 'add' | 'remove' };

/** smb_app_state_sync: contacts added, edited or removed in the WhatsApp Business app. */
export function parseStateSync(value: Raw): ParsedContact[] {
  const out: ParsedContact[] = [];
  for (const item of Array.isArray(value?.state_sync) ? value.state_sync : []) {
    if (item?.type !== 'contact' || !['add', 'remove'].includes(item.action)) continue;
    const phone = normalizePhone(item.contact?.phone_number);
    if (!phone) continue;
    out.push({ phone, action: item.action, name: String(item.contact?.full_name || item.contact?.first_name || '').slice(0, 150) || null });
  }
  return out;
}
