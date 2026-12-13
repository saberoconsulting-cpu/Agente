/// <reference types="jest" />
import { VoiceService } from './voice.service';

function fixture(used: number, ms: number, minutes = 0) {
  const db = { sharedQuery: jest.fn().mockResolvedValue({rows:[{used,ms}]}) };
  const config = {get:(key:string)=>key==='PLATFORM_ADMIN_COMPANY_ID'?'internal':key==='VOICE_TOKEN'?'t'.repeat(32):'http://voice:8080'};
  const vision = {planPeriod:jest.fn().mockResolvedValue({plan:'basic',period:'2026-12'})};
  const platform = {assertCompany:jest.fn(),audioPlan:jest.fn().mockResolvedValue({
    audio_count:50,audio_enabled:true,audio_manual:true,audio_minutes:minutes,
  })};
  const service = new VoiceService(db as any,config as any,vision as any,platform as any,{} as any);
  return {service,db,vision,platform};
}

describe('Company voice allowance',()=>{
  it('uses the configured internal allowance only for the unassigned platform account',async()=>{
    const {service,vision,platform}=fixture(0,0);
    vision.planPeriod.mockResolvedValue({plan:'none',period:'2026-12'});
    platform.audioPlan.mockImplementation(async (id:string)=>id==='unlimited'
      ? {audio_enabled:true,audio_manual:true,audio_count:500}:undefined);
    expect(await service.usage('internal')).toMatchObject({plan:'unlimited',enabled:true,manual:true,limit:500});
    expect(await service.usage('other')).toMatchObject({plan:'none',enabled:false,manual:false,limit:0});
    vision.planPeriod.mockResolvedValue({plan:'basic',period:'2026-12'});
    expect((await service.usage('internal')).plan).toBe('basic');
  });
  it.each([[40,80],[45,90],[50,100]])('reports %i successful recordings',async(used,percent)=>{
    const {service,db}=fixture(used,5000);
    expect(await service.usage('company-a')).toMatchObject({percent,renew:'2027-01-01T00:00:00.000Z',manual:true});
    expect(db.sharedQuery).toHaveBeenCalledWith(expect.stringContaining('company_id=$1'),['company-a','2026-12']);
  });

  it('also stops at the configured minute cap, without fetching audio or disabling manual send',async()=>{
    const {service}=fixture(2,60000,1);
    const load=jest.fn();
    expect(await service.transcribe('company-b','id','inbound',load)).toBe('');
    expect(load).not.toHaveBeenCalled();
    await expect(service.allowManual('company-b')).resolves.toBeUndefined();
  });

  it('never renews the trial at the month boundary',async()=>{
    const {service,vision}=fixture(0,0);
    vision.planPeriod.mockResolvedValue({plan:'trial',period:'trial'});
    expect((await service.usage('trial-company')).renew).toBeNull();
  });
});
