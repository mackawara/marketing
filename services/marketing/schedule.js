const { advertService } = require('../advertServices');
const { postStatus } = require('../statusService');
const channelService = require('../channel.service');
const store = require('./store');
const { runJob } = require('./jobs');
const { sendReport } = require('./report');

// Every scheduled marketing job. Schedules are node-cron expressions in
// Africa/Harare time (index.js passes CRON_TZ). To change when something goes
// out, change it here.
const MARKETING_SCHEDULE = [
  { name: 'status-tip', schedule: '30 7 * * *', run: () => postStatus('tip') },
  { name: 'status-poster', schedule: '0 13 * * *', run: () => postStatus('poster') },
  { name: 'status-offer', schedule: '0 19 * * *', run: () => postStatus('offer') },
  // Two runs so a long list of groups is spread over the day. Each run only
  // posts to groups that are due, so no group hears from us twice.
  { name: 'groups', schedule: '30 12 * * 1-6', run: advertService },
  { name: 'groups', schedule: '30 17 * * 1-6', run: advertService },
  { name: 'channel', schedule: '30 10 * * 2,4,6', run: () => channelService.postNext() },
  { name: 'report', schedule: '30 8 * * 1', run: sendReport, evenIfPaused: true },
];

const runScheduled = (job) =>
  runJob(job.name, async () => {
    if (!job.evenIfPaused && (await store.isPaused())) {
      console.log(`[marketing] Paused, skipping ${job.name}.`);
      return { skipped: 'marketing is paused' };
    }
    return job.run();
  });

module.exports = { MARKETING_SCHEDULE, runScheduled };
