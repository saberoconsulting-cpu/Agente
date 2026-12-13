/// <reference types="jest" />
import { WhatsappService } from './whatsapp.service';
import axios from 'axios';

describe('WhatsappService connection resolution', () => {
  function createService(connection?: any) {
    const config = {
      get: jest.fn((key: string) => {
        const values: Record<string, string> = {
          COMPANY_ID: 'sabero',
          META_ACCESS_TOKEN: 'global-token',
          META_PHONE_NUMBER_ID: 'global-phone',
        };
        return values[key];
      }),
    };
    const connections = {
      findActiveByPhoneNumberId: jest.fn().mockResolvedValue(connection || null),
      findActiveForCompany: jest.fn().mockResolvedValue(connection || null),
      decryptAccessToken: jest.fn().mockReturnValue('tenant-token'),
      serverNumberAllowed: jest.fn().mockReturnValue(true),
    };
    const service = new WhatsappService(
      config as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      connections as any,
      {} as any,
      { managed: false, assertCompany: jest.fn() } as any,
      { ensure: jest.fn(async () => undefined), isRouted: () => false, defaultCompanyId: 'sabero' } as any,
    );

    return { service, config, connections };
  }

  it('resolves inbound company from the webhook phone_number_id', async () => {
    const { service, connections } = createService({
      company_id: 'tenant-1',
      phone_number_id: 'phone-1',
    });

    await expect((service as any).resolveCompanyId('phone-1')).resolves.toBe('tenant-1');
    expect(connections.findActiveByPhoneNumberId).toHaveBeenCalledWith('phone-1');
  });

  it('rejects an unknown number instead of routing it to the default company', async () => {
    const { service } = createService();

    await expect((service as any).resolveCompanyId('unknown-phone')).rejects.toThrow('Unknown WhatsApp phone number');
  });

  it('recognizes the explicitly configured server number', async () => {
    const { service } = createService();
    await expect((service as any).resolveCompanyId('global-phone')).resolves.toBe('sabero');
  });

  it('uses tenant credentials when a company has an active connection', async () => {
    const { service, connections } = createService({
      company_id: 'tenant-1',
      phone_number_id: 'tenant-phone',
      encrypted_access_token: 'encrypted-token',
    });

    await expect((service as any).resolveSendCredentials('tenant-1')).resolves.toEqual({
      token: 'tenant-token',
      phoneNumberId: 'tenant-phone',
    });
    expect(connections.decryptAccessToken).toHaveBeenCalled();
  });

  it('uses the receiving number and its Messaging account for replies', async () => {
    const { service, connections } = createService({
      company_id: 'tenant-1', phone_number_id: 'tenant-phone', metadata: { messaging_account_id: '101' },
    });
    await expect((service as any).resolveSendCredentials('tenant-1', 'tenant-phone')).resolves.toEqual({
      token: 'tenant-token', phoneNumberId: 'tenant-phone', messagingAccountId: '101',
    });
    expect(connections.findActiveForCompany).toHaveBeenCalledWith('tenant-1', 'tenant-phone');
  });

  it('requires the Meta signature when Embedded Signup is configured', () => {
    const { service, config } = createService();
    config.get.mockImplementation((key: string) => key === 'WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID' ? '123' : '');
    expect(() => (service as any).validateSignature()).toThrow('Missing Meta signature');
  });

  it('does not treat standby traffic as incoming conversations', () => {
    const { service } = createService();
    expect((service as any).extractMessages({ entry: [{ changes: [{
      field: 'standby', value: { metadata: { phone_number_id: 'tenant-phone' },
        messages: [{ id: 'standby-1', from: '51900000000' }] },
    }] }] })).toEqual([]);
  });

  it('uses the server number for the platform owner company without its own connection', async () => {
    const { service } = createService();

    await expect((service as any).resolveSendCredentials('sabero')).resolves.toEqual({
      token: 'global-token',
      phoneNumberId: 'global-phone',
    });
  });

  it('never sends a client company through the platform number', async () => {
    const { service, connections } = createService();
    connections.serverNumberAllowed.mockReturnValue(false);

    await expect((service as any).resolveSendCredentials('tenant-1')).rejects.toThrow('aún no vinculó su número');
  });

  it('accepts WHATSAPP_ACCESS_TOKEN when META_ACCESS_TOKEN is absent', async () => {
    const { service, config } = createService();
    config.get.mockImplementation((key: string) => ({
      WHATSAPP_ACCESS_TOKEN: 'permanent-token',
      WHATSAPP_TOKEN: 'legacy-token',
      WHATSAPP_PHONE_NUMBER_ID: 'real-phone',
    } as Record<string, string>)[key]);
    await expect((service as any).resolveSendCredentials()).resolves.toEqual({
      token: 'permanent-token', phoneNumberId: 'real-phone',
    });
  });

  it('uploads MP4 and sends it as a manual WhatsApp video', async () => {
    const { service } = createService();
    jest.spyOn(service as any, 'resolveSendCredentials').mockResolvedValue({ token: 'token', phoneNumberId: 'phone' });
    const upload = jest.spyOn(axios, 'post').mockResolvedValue({ data: { id: 'video-media-id' } } as any);
    const deliver = jest.spyOn(service as any, 'deliver').mockResolvedValue({ provider_message_id: 'sent' });
    try {
      const mediaId = await service.uploadMedia('sabero', {
        buffer: Buffer.from('video'),
        originalname: 'tour.mp4',
        mimetype: 'video/mp4',
      });
      await service.sendOperator('sabero', '51900000000', {
        text: 'Mira el recorrido',
        media: { id: mediaId, filename: 'tour.mp4', mime_type: 'video/mp4' },
      }, 'Ana');
      expect(deliver).toHaveBeenCalledWith('51900000000',
        { type: 'video', video: { id: 'video-media-id', caption: 'Mira el recorrido' } },
        'Mira el recorrido', 'sabero',
        { sender: 'human', sender_name: 'Ana', attachment: {
          id: 'video-media-id', kind: 'video', filename: 'tour.mp4', mime_type: 'video/mp4',
        } });
    } finally {
      upload.mockRestore();
    }
  });

  it('sends a previously configured public MP4 link manually', async () => {
    const { service } = createService();
    const deliver = jest.spyOn(service as any, 'deliver').mockResolvedValue({ provider_message_id: 'sent' });
    await service.sendOperator('sabero', '51900000000', {
      videoLink: { url: 'https://example.org/tour.mp4', title: 'Tour anterior' },
    }, 'Ana');
    expect(deliver).toHaveBeenCalledWith('51900000000',
      { type: 'video', video: { link: 'https://example.org/tour.mp4', caption: 'Tour anterior' } },
      'Tour anterior', 'sabero', { sender: 'human', sender_name: 'Ana' });
  });

  it('routes a received message to the agent and sends its answer', async () => {
    const { service } = createService();
    const agent = { respondToMessage: jest.fn().mockResolvedValue({ answer: 'Hola desde SABERO' }) };
    (service as any).salesAgent = agent;
    const send = jest.spyOn(service as any, 'sendText').mockResolvedValue(undefined);
    await (service as any).processInboundMessage(
      { id: 'inbound-1', phoneNumberId: 'global-phone', from: '51900000000', text: { body: 'Hola' } },
      { conversationId: 'conversation-1', leadId: 'lead-1' },
    );
    expect(agent.respondToMessage).toHaveBeenCalledWith({ companyId: 'sabero', message: 'Hola',
      conversationId: 'conversation-1', leadId: 'lead-1', inboundMessageId: 'inbound-1' });
    expect(send).toHaveBeenCalledWith('51900000000', 'Hola desde SABERO', 'sabero', 'global-phone');
  });

  it('uploads a private library video to WhatsApp before an automatic send', async () => {
    const { service } = createService();
    const video = {
      id: 'video-a', title: 'Recorrido', description: 'Sala y cocina', when: 'Cuando lo pidan',
      storage_key: 'sabero/agent-videos/00000000-0000-4000-8000-000000000001.mp4',
    };
    (service as any).salesAgent = { respondToMessage: jest.fn().mockResolvedValue({ answer: 'Aquí está.', videos: [video] }) };
    (service as any).agentVideoStorage = { read: jest.fn().mockResolvedValue(Buffer.from('video')) };
    jest.spyOn(service as any, 'sendText').mockResolvedValue({ provider_message_id: 'text-sent' });
    const upload = jest.spyOn(service, 'uploadMedia').mockResolvedValue('provider-media-a');
    const deliver = jest.spyOn(service as any, 'deliver').mockResolvedValue({ provider_message_id: 'sent' });

    await (service as any).processInboundMessage(
      { id: 'inbound-video', phoneNumberId: 'global-phone', from: '51900000000', text: { body: 'Muéstrame el recorrido' } },
      { conversationId: 'conversation-video', leadId: 'lead-video' },
    );

    expect(upload).toHaveBeenCalledWith('sabero', expect.objectContaining({ mimetype: 'video/mp4' }));
    expect(deliver).toHaveBeenCalledWith('51900000000',
      { type: 'video', video: { id: 'provider-media-a', caption: 'Recorrido' } },
      '[Video] Recorrido', 'sabero', { sender: 'ai' }, 'global-phone');
  });

  it('does not generate another answer for a duplicate webhook message', async () => {
    const { service } = createService();
    jest.spyOn(service as any, 'saveInboundEvent').mockResolvedValue('event-1');
    jest.spyOn(service as any, 'upsertInboundMessage').mockResolvedValue({ inserted: false });
    const process = jest.spyOn(service as any, 'processInboundMessage').mockResolvedValue(undefined);
    await service.receiveWebhook({ entry: [{ changes: [{ value: { metadata: { phone_number_id: 'global-phone' }, messages: [
      { id: 'duplicate', from: '51900000000', type: 'text', text: { body: 'Hola' } },
    ] } }] }] });
    expect(process).not.toHaveBeenCalled();
  });

  it('leaves the autonomous agent silent only for an explicitly taken conversation',async()=>{
    const {service}=createService();
    const agent={respondToMessage:jest.fn()};(service as any).salesAgent=agent;
    (service as any).control={get:jest.fn().mockResolvedValue({mode:'human',assignee_id:'advisor'})};
    const send=jest.spyOn(service as any,'sendText').mockResolvedValue(undefined);
    await (service as any).processInboundMessage({id:'inbound',phoneNumberId:'global-phone',from:'51900000000',text:{body:'Hola'}},{conversationId:'chat',leadId:'lead'});
    expect(agent.respondToMessage).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled();
  });
  it('checks ownership again before sending an AI response that was already being generated',async()=>{
    const {service}=createService();
    const agent={respondToMessage:jest.fn().mockResolvedValue({answer:'Respuesta original del agente'})};(service as any).salesAgent=agent;
    const finalCheck=jest.fn().mockResolvedValue(undefined);
    (service as any).control={get:jest.fn().mockResolvedValue({mode:'auto',version:'before-takeover'}),sendIfAutomatic:finalCheck};
    const send=jest.spyOn(service as any,'sendText').mockResolvedValue(undefined);
    await (service as any).processInboundMessage({id:'inbound',phoneNumberId:'global-phone',from:'51900000000',text:{body:'Hola'}},{conversationId:'chat',leadId:'lead'});
    expect(finalCheck).toHaveBeenCalledWith('sabero','chat','before-takeover',expect.any(Function));expect(send).not.toHaveBeenCalled();
  });
});
