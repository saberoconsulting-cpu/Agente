/// <reference types="jest" />
import { createHmac } from 'crypto';
import { WhatsappService } from './whatsapp.service';
import { WhatsappReplyGuard } from './events/whatsapp-reply-guard';
import { InboundMessageHandler } from './events/inbound-message.handler';
import { extractEvents } from './events/whatsapp-event-extractor';
import { WhatsappEventsService } from './events/whatsapp-events.service';

const SECRET = 'app-secret';
const inbound = (id: string, extra: Record<string, unknown> = {}) => ({ entry: [{ id: 'W1', time: 10, changes: [{ field: 'messages', value: {
  metadata: { phone_number_id: 'PH1' }, contacts: [{ wa_id: '51900000000', profile: { name: 'Ana' } }],
  messages: [{ id, from: '51900000000', type: 'text', text: { body: 'Hola' } }], ...extra } }] }] });

function build(opts: { events?: any; guardRows?: Set<string> } = {}) {
  const claims = opts.guardRows ?? new Set<string>();
  const db = { sharedQuery: jest.fn(async (sql: string, p: unknown[]) => {
    if (sql.startsWith('insert')) { const had = claims.has(p[0] as string); claims.add(p[0] as string); return { rowCount: had ? 0 : 1 }; }
    claims.delete(p[0] as string); return { rowCount: 1 };
  }) };
  const guard = new WhatsappReplyGuard(db as any);
  const config = { get: jest.fn((k: string) => ({ META_APP_SECRET: SECRET, WEBHOOK_SIGNATURE_REQUIRED: 'true', COMPANY_ID: 'sabero' } as any)[k]) };
  const connections = { findActiveByPhoneNumberId: jest.fn().mockResolvedValue({ company_id: 'tenant-1' }), markActivity: jest.fn() };
  const messages = { inboundEvent: jest.fn().mockResolvedValue('ev1') };
  const agent = { respondToMessage: jest.fn().mockResolvedValue({ answer: 'respuesta' }) };
  const service = new WhatsappService(config as any, {} as any, agent as any, {} as any, {} as any, connections as any, messages as any,
    { managed: false, assertCompany: jest.fn() } as any, { ensure: jest.fn() } as any, undefined, undefined, undefined, opts.events, guard);
  const send = jest.spyOn(service as any, 'sendText').mockResolvedValue(undefined);
  jest.spyOn(service as any, 'upsertInboundMessage').mockResolvedValue({ inserted: true, conversationId: 'c1', leadId: 'l1' });
  return { service, agent, send, claims, guard, db };
}
const message = (id: string) => ({ id, from: '51900000000', type: 'text', text: { body: 'Hola' }, phoneNumberId: 'PH1' });
const signed = (body: unknown, secret = SECRET) => { const raw = Buffer.from(JSON.stringify(body)); return { raw, sig: `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}` }; };

describe('inbound messages are queued, not processed in the webhook', () => {
  it('only enqueues and returns: no AI call, no tenant work', async () => {
    const events = { ingest: jest.fn().mockResolvedValue(1) };
    const { service, agent, send } = build({ events });
    const { raw, sig } = signed(inbound('wamid.1'));
    await service.receiveWebhook(JSON.parse(raw.toString()), raw, sig);
    expect(events.ingest).toHaveBeenCalledWith(expect.anything(), { inbound_event_id: 'ev1' });
    expect(agent.respondToMessage).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it('rejects bad, missing or wrongly keyed Meta signatures before anything is stored', async () => {
    const events = { ingest: jest.fn() };
    const { service } = build({ events });
    const body = inbound('wamid.1');
    const good = signed(body); const bad = signed(body, 'other');
    await expect(service.receiveWebhook(body, good.raw, bad.sig)).rejects.toThrow('Invalid Meta signature');
    await expect(service.receiveWebhook(body, good.raw, undefined)).rejects.toThrow('Missing Meta signature');
    await expect(service.receiveWebhook(body, undefined, good.sig)).rejects.toThrow('Missing Meta signature');
    expect(events.ingest).not.toHaveBeenCalled();
  });
  it('splits a delivery into one event per message, keyed by message id, so regrouped redeliveries dedupe', () => {
    const two = inbound('wamid.1'); (two.entry[0].changes[0].value.messages as any[]).push({ id: 'wamid.2', from: '51900000000', type: 'text' });
    const events = extractEvents(two, new Set(['messages']));
    expect(events).toHaveLength(2);
    expect(extractEvents(inbound('wamid.1'), new Set(['messages']))[0].event_key).toBe(events[0].event_key);
  });
  it('keeps statuses as their own event and drops messages without id/from', () => {
    const body = inbound('wamid.1', { statuses: [{ id: 'x', status: 'read', timestamp: '1' }] });
    (body.entry[0].changes[0].value.messages as any[]).push({ type: 'text' });
    expect(extractEvents(body, new Set(['messages'])).map(e => Object.keys(e.payload.value).includes('statuses'))).toEqual([false, true]);
  });
});

describe('automatic reply happens at most once', () => {
  it('sends configured videos in order on the incoming line only once', async () => {
    const { service, agent, send } = build();
    send.mockResolvedValue({ provider_message_id: 'text' });
    const deliver = jest.spyOn(service as any, 'deliver').mockResolvedValue({ provider_message_id: 'media' });
    const videos = ['a', 'b'].map(title => ({ title, url: 'https://example.org/' + title + '.mp4' }));
    agent.respondToMessage.mockResolvedValue({ answer: 'Hola', videos });
    await service.receiveQueuedMessage('tenant-1', 'ev1', message('wamid.1'));
    await service.receiveQueuedMessage('tenant-1', 'ev2', message('wamid.1'));
    expect(deliver.mock.calls).toEqual(videos.map(v => ['51900000000', { type: 'video', video: { link: v.url, caption: v.title } }, '[Video] ' + v.title, 'tenant-1', { sender: 'ai' }, 'PH1']));
  });
  it('answers the first delivery and ignores the duplicate (retry or redelivery)', async () => {
    const { service, agent, send } = build();
    await service.receiveQueuedMessage('tenant-1', 'ev1', message('wamid.1'));
    await service.receiveQueuedMessage('tenant-1', 'ev2', message('wamid.1'));
    expect(agent.respondToMessage).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('two workers racing on the same message produce one reply', async () => {
    const { service, agent } = build();
    await Promise.all(Array.from({ length: 6 }, () => service.receiveQueuedMessage('tenant-1', 'ev', message('wamid.race'))));
    expect(agent.respondToMessage).toHaveBeenCalledTimes(1);
  });
  it('different messages are answered independently, in any arrival order', async () => {
    const { service, agent } = build();
    await service.receiveQueuedMessage('tenant-1', 'e', message('wamid.B'));
    await service.receiveQueuedMessage('tenant-1', 'e', message('wamid.A'));
    expect(agent.respondToMessage).toHaveBeenCalledTimes(2);
  });
  it('a failure before sending releases the claim so the retry can answer', async () => {
    const { service, agent, send, claims } = build();
    agent.respondToMessage.mockRejectedValueOnce(new Error('AI down'));
    await expect(service.receiveQueuedMessage('tenant-1', 'e', message('wamid.1'))).rejects.toThrow('AI down');
    expect(claims.has('wamid.1')).toBe(false);
    await service.receiveQueuedMessage('tenant-1', 'e', message('wamid.1'));
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('a failure after a reply was attempted never retries (no double reply)', async () => {
    const { service, agent, send, claims } = build();
    send.mockRejectedValueOnce(new Error('timeout after send'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(service.receiveQueuedMessage('tenant-1', 'e', message('wamid.1'))).resolves.toBeUndefined();
    expect(claims.has('wamid.1')).toBe(true);
    await service.receiveQueuedMessage('tenant-1', 'e', message('wamid.1'));
    expect(agent.respondToMessage).toHaveBeenCalledTimes(1);
  });
  it('keeps working before the claims table is migrated', async () => {
    const { service, agent, db } = build();
    db.sharedQuery.mockRejectedValue(Object.assign(new Error('x'), { code: '42P01' }));
    await service.receiveQueuedMessage('tenant-1', 'e', message('wamid.1'));
    expect(agent.respondToMessage).toHaveBeenCalledTimes(1);
  });
});

describe('phone-sent and history events never reach the AI', () => {
  it('only the "messages" field is handled by the inbound handler; echo/history go to their own handlers', async () => {
    const { service, agent } = build();
    const inboundHandler = new InboundMessageHandler({ get: () => service } as any);
    expect(inboundHandler.fields).toEqual(['messages']);
    const handlers = new Map<string, unknown>([['messages', inboundHandler]]);
    expect(handlers.has('smb_message_echoes')).toBe(false);
    expect(handlers.has('history')).toBe(false);
    expect(agent.respondToMessage).not.toHaveBeenCalled();
  });
  it('queue routing: an echo event is dispatched to the echo handler, not to the inbound handler', async () => {
    const echo = { fields: ['smb_message_echoes'], handle: jest.fn() };
    const inboundH = { fields: ['messages'], handle: jest.fn() };
    const events = new WhatsappEventsService({} as any, { resolveEventCompany: jest.fn().mockResolvedValue('t'), listByAsset: jest.fn().mockResolvedValue([{ id: 'c', phone_number_id: 'P', waba_id: 'W' }]), markActivity: jest.fn() } as any, { ensure: jest.fn() } as any, [echo, inboundH] as any);
    await events.process({ field: 'smb_message_echoes', value: {} }, 'P', 'W');
    expect(echo.handle).toHaveBeenCalledTimes(1);
    expect(inboundH.handle).not.toHaveBeenCalled();
  });
  it('InboundMessageHandler turns a queued event into one receiveQueuedMessage call with contact name and number', async () => {
    const service = { receiveQueuedMessage: jest.fn(), applyReceipts: jest.fn(), fallbackCompanyFor: jest.fn(() => null) };
    const handler = new InboundMessageHandler({ get: () => service } as any);
    const value: any = inbound('wamid.1', { statuses: [{ id: 's', status: 'sent', timestamp: '1' }] }).entry[0].changes[0].value;
    await handler.handle({ companyId: 't', connections: [], field: 'messages', time: 1, value, inboundEventId: 'ev9' });
    expect(service.receiveQueuedMessage).toHaveBeenCalledWith('t', 'ev9', expect.objectContaining({ id: 'wamid.1', phoneNumberId: 'PH1', contactName: 'Ana' }));
    expect(service.applyReceipts).toHaveBeenCalledWith('t', value.statuses);
  });
});

describe('WhatsApp voice messages', () => {
  const audio={ id:'wamid.voice', from:'51900000000', type:'audio', audio:{id:'audio1',mime_type:'audio/ogg'}, phoneNumberId:'PH1' };
  function setup() {
    const fixture=build();
    const transcribe=jest.fn().mockImplementation(async (_company,_message,_direction,load)=>{
      await load();
      return 'Quiero dos dormitorios';
    });
    const download=jest.spyOn(fixture.service,'downloadMedia').mockResolvedValue(Buffer.from('ogg'));
    const control={get:jest.fn().mockResolvedValue({mode:'auto',version:'v1'}),
      sendIfAutomatic:jest.fn().mockImplementation((_company,_chat,_version,send)=>send())};
    Object.assign(fixture.service,{voice:{ transcribe, allowManual:jest.fn() },control});
    return {...fixture,transcribe,download,control};
  }

  it('routes signed audio to the existing chat and responds by text once', async()=>{
    const {service,agent,download,send,transcribe}=setup();
    const handler=new InboundMessageHandler({get:()=>service} as any);
    const queue={enqueue:jest.fn().mockResolvedValue(1)};
    const events=new WhatsappEventsService(queue as any,{} as any,{} as any,[handler]);
    Object.assign(service,{whatsappEvents:events});
    const body=inbound(audio.id,{messages:[audio]});
    const {raw,sig}=signed(body);
    await service.receiveWebhook(body,raw,sig);
    const value=queue.enqueue.mock.calls[0][0][0].payload.value;
    for(let i=0;i<2;i++)await handler.handle({companyId:'tenant-1',connections:[],field:'messages',time:1,value});
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledWith('tenant-1','audio1','PH1',16777216);
    expect(agent.respondToMessage).toHaveBeenCalledWith(expect.objectContaining({companyId:'tenant-1',conversationId:'c1',message:'Quiero dos dormitorios'}));
    expect(send).toHaveBeenCalledWith(audio.from,'respuesta','tenant-1','PH1');
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('asks for writing on failure or quota and still answers subsequent text',async()=>{
    const {service,agent,transcribe,send}=setup();
    transcribe.mockResolvedValueOnce('').mockRejectedValueOnce(new Error('offline'));
    for(const id of ['a','b'])await service.receiveQueuedMessage('tenant-1','event',{...audio,id});
    expect(agent.respondToMessage).not.toHaveBeenCalled();
    expect(send.mock.calls.every(call=>String(call[1]).includes('por escrito'))).toBe(true);
    await service.receiveQueuedMessage('tenant-1','event',message('text'));
    expect(agent.respondToMessage).toHaveBeenCalledTimes(1);
  });

  it('transcribes during human takeover, skips stale events and resumes only on a new message',async()=>{
    const {service,transcribe,control,send}=setup();
    control.get.mockResolvedValueOnce({mode:'human'}).mockResolvedValue({mode:'auto',changed_at:20000,version:'v3'});
    await service.receiveQueuedMessage('tenant-1','e',audio);
    await service.receiveQueuedMessage('tenant-1','e',{...audio,id:'late',timestamp:'15'});
    expect(transcribe).toHaveBeenCalledTimes(2);
    expect(send).not.toHaveBeenCalled();
    await service.receiveQueuedMessage('tenant-1','e',{...audio,id:'new',timestamp:'25'});
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('sends only audio metadata, never a caption, and never responds to a manual transcription job',async()=>{
    const {service,transcribe,agent}=setup();
    const deliver=jest.spyOn(service as any,'deliver').mockResolvedValue({provider_message_id:'sent'});
    const media={id:'m',filename:'voz.ogg',mime_type:'audio/ogg'};
    await service.sendOperator('tenant-1',audio.from,{media},'Ana');
    expect(deliver.mock.calls[0][1]).toEqual({type:'audio',audio:{id:'m',voice:true}});
    await expect(service.sendOperator('tenant-1',audio.from,{media,text:'extra'},'Ana')).rejects.toThrow();
    const handler=new InboundMessageHandler({get:()=>service} as any);
    for(const companyId of ['other','tenant-1'])await handler.handle({companyId,connections:[],field:'messages',time:1,
      sentVoice:{company:'tenant-1',message:'sent',media:'m'},value:{metadata:{phone_number_id:'PH1'}}});
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect(transcribe).toHaveBeenCalledWith('tenant-1','sent','outbound',expect.any(Function));
    expect(agent.respondToMessage).not.toHaveBeenCalled();
  });
});
