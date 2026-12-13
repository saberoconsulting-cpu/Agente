import { NestFactory } from '@nestjs/core';
import { AppModule } from './modules/app.module';
import { QueueService } from './modules/queue/queue.service';
import { FollowupsService } from './modules/followups/followups.service';
import { GoogleDriveService } from './modules/google-drive/google-drive.service';
import { OpportunitiesService } from './modules/opportunities/opportunities.service';
import { PlatformService } from './modules/platform/platform.service';
import { RetentionService } from './modules/retention/retention.service';
import { TenantService } from './modules/tenancy/tenant.service';
import { WhatsappReplyGuard } from './modules/whatsapp/events/whatsapp-reply-guard';
import { WhatsappEventsService } from './modules/whatsapp/events/whatsapp-events.service';
import { tenantContext } from './modules/tenancy/tenant-context';
import { processWorkerJob, WORKER_POLL_INTERVAL_MS } from './worker-job';

async function run() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const queue = app.get(QueueService);
  const followups = app.get(FollowupsService);
  const drive = app.get(GoogleDriveService);
  const opportunities = app.get(OpportunitiesService);
  const platform = app.get(PlatformService);
  const tenants = app.get(TenantService);
  const retention = app.get(RetentionService);
  const whatsappEvents = app.get(WhatsappEventsService);
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      if (platform.managed) await platform.company();
      const companies = await tenants.activeCompanyIds();
      for (const companyId of companies.length ? companies : [tenants.defaultCompanyId]) {
        try {
          await tenants.ensure(companyId);
          await tenantContext.run({ companyId }, async () => {
            for (const job of await queue.claim()) {
              try {
                await processWorkerJob(job, { followups, drive, opportunities });
                await queue.complete(job.id);
              } catch (error) {
                await queue.fail(job.id, job.attempts, error instanceof Error ? error.message : String(error));
              }
            }
          });
        } catch (error) {
          console.warn(`Worker tick postponed for ${companyId}`, { error: error instanceof Error ? error.message : 'Dependency unavailable' });
        }
      }
    } catch (error) {
      console.warn('Worker tick postponed', { error: error instanceof Error ? error.message : 'Dependency unavailable' });
    } finally { running = false; }
  };
  const enqueueAll = async () => {
    const companies = await tenants.activeCompanyIds();
    for (const companyId of companies.length ? companies : [tenants.defaultCompanyId]) {
      try {
        await tenants.ensure(companyId);
        await tenantContext.run({ companyId }, async () => {
          await drive.enqueueAllCompanies();
          await opportunities.enqueueReviewAllCompanies();
          await retention.purgeIfDue(companyId).catch(error => console.warn(`Retention postponed for ${companyId}`, { error: error instanceof Error ? error.message : 'Unavailable' }));
        });
      } catch (error) {
        console.warn(`Enqueue postponed for ${companyId}`, { error: error instanceof Error ? error.message : 'Dependency unavailable' });
      }
    }
  };
  // WhatsApp webhook events live in ONE shared queue, so draining costs the same for 10 or 10,000 companies.
  // Several workers can run side by side: claims use SKIP LOCKED and an unfinished lease expires.
  // Several independent lanes: a slow AI reply holds one lane, never the whole queue. Workers on other machines
  // can run the same loop at the same time (FOR UPDATE SKIP LOCKED), which is how throughput scales out.
  const EVENT_BATCH = Number(process.env.WHATSAPP_EVENT_BATCH || 10);
  const EVENT_LANES = Math.max(1, Number(process.env.WHATSAPP_EVENT_LANES || 4));
  const EVENT_CONCURRENCY = Number(process.env.WHATSAPP_EVENT_CONCURRENCY || 5);
  const replyGuard = app.get(WhatsappReplyGuard);
  // Keep ordinary messages and delivery receipts moving during CPU-bound recognition.
  const lane = async (audioOnly = false) => {
    let busy = false;
    const run = async () => {
      if (busy) return;
      busy = true;
      try {
        let claimed: number;
        const batch = audioOnly ? 1 : EVENT_BATCH;
        do claimed = await whatsappEvents.drain(batch, audioOnly ? 1 : EVENT_CONCURRENCY, audioOnly);
        while (claimed >= batch);
      } catch (error) {
        console.warn('WhatsApp event drain postponed', { error: error instanceof Error ? error.message : 'Unavailable' });
      } finally { busy = false; }
    };
    setInterval(() => void run(), Number(process.env.WHATSAPP_EVENT_POLL_MS || 1000));
  };
  for (let index = 0; index < EVENT_LANES; index++) await lane();
  await lane(true);
  await lane(true);
  setInterval(() => void Promise.all([whatsappEvents.purge(), replyGuard.purge()]).catch(() => undefined), 6 * 3600 * 1000);
  await enqueueAll();
  await tick();
  setInterval(() => void tick(), WORKER_POLL_INTERVAL_MS);
  setInterval(() => void enqueueAll(), Number(process.env.DRIVE_SYNC_INTERVAL_MS || 900000));
}

void run();
