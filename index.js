process.on('unhandledRejection', (reason, promise) => {
  console.error('[unhandledRejection] Unhandled promise rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[uncaughtException] Uncaught exception — exiting for PM2 restart:', err);
  process.exit(1);
});

const connectDB = require("./config/database");
const config = require("./config");
const { client, startClientHealthHeartbeat, startupHealthCheck, setClientReady, restartClient } = require("./config/wwebjsConfig");
const qrcode = require("qrcode-terminal");
const { initDriveCache } = require("./services/googleDrive");
const { harvestGroupContacts } = require("./services/harvestContacts");
const { MARKETING_SCHEDULE, runScheduled } = require("./services/marketing/schedule");
const { STAFF_REMINDERS } = require("./services/staffReminders");
const { startWebhookServer } = require("./services/webhookServer");

const timeDelay = require('./UTILS/timeDelay');
const { cleanupBeforeInit } = require('./UTILS/cleanupChrome');
let isReadyBootstrapComplete = false;
// connect to mongodb before running anything on the app
connectDB().then(async () => {
  // List the Google Drive pictures at startup
  await initDriveCache();

  // Receives Standuply results. Independent of the WhatsApp client, so
  // submissions are still recorded while it is (re)starting.
  startWebhookServer();

  console.log("initialising client, be patient");
  cleanupBeforeInit();
  startClientHealthHeartbeat();
  client.initialize();
  // A cold start has to launch Chromium, load WhatsApp Web and restore the
  // session from disk. On a small ARM instance that regularly exceeds 60s, and
  // the penalty was a hard exit into another cold start that was no faster —
  // until PM2 hit max_restarts and stopped trying. Give it room.
  startupHealthCheck(240000);

  //messaging client resources
  const clientOn = require("./config/helperFunction/clientOn");

  client.on("authenticated", async (session) => {
    console.log(`client authenticated`);
  });

  client.on("qr", (qr) => {
    console.log("qr stage");
    qrcode.generate(qr, { small: true });
    console.log(qr);
  });

  client.on("ready", async () => {
    console.log("Client is ready!");
    setClientReady(true);

    if (isReadyBootstrapComplete) {
      console.log('Ready bootstrap already complete, skipping duplicate scheduler setup.');
      return;
    }

    isReadyBootstrapComplete = true;

    await timeDelay(2000);
    try {
      await client.sendMessage(config.ME, "pipeline confirmed");
    } catch (err) {
      console.error('[startup] Could not send startup confirmation:', err.message);
    }
    //functions abd resources
    //Helper Functions
    const cron = require("node-cron");

    // All schedules are local business time. Without an explicit timezone
    // node-cron uses the system TZ, which is UTC on the server — so these were
    // firing two hours earlier than intended.
    const CRON_TZ = { timezone: 'Africa/Harare' };

    // Group, Status and channel posts, and the weekly report. The timetable
    // lives in services/marketing/schedule.js.
    for (const job of MARKETING_SCHEDULE) {
      cron.schedule(job.schedule, async () => {
        try {
          await runScheduled(job);
        } catch (err) {
          console.error(`[cron:marketing:${job.name}] Unhandled error:`, err);
        }
      }, CRON_TZ);
    }

    // Harvest group contacts daily at 02:00 CAT
    cron.schedule('0 2 * * *', async () => {
      try {
        await harvestGroupContacts();
      } catch (err) {
        console.error('[cron:harvestGroupContacts] Unhandled error:', err);
      }
    }, CRON_TZ);

    // Staff reminders (STAFF_NUMBERS in .env): the 08:00 standup reminder, the
    // 09:30 nudge and 10:00 summary. The list lives in services/staffReminders.js.
    for (const reminder of STAFF_REMINDERS) {
      cron.schedule(reminder.schedule, async () => {
        try {
          await reminder.run();
        } catch (err) {
          console.error(`[cron:staffReminder:${reminder.name}] Unhandled error:`, err);
        }
      }, CRON_TZ);
    }

    // Proactive recycle in a quiet window, clear of every other schedule.
    // Chromium memory growth is invisible to PM2's max_memory_restart (that
    // only measures the Node process), so without this the kernel eventually
    // picks the moment for us — usually mid-broadcast.
    cron.schedule('0 3 * * *', async () => {
      console.log('[cron:recycle] Scheduled daily client recycle.');
      await restartClient('scheduled-daily-recycle');
    }, CRON_TZ);

    // Initial harvest 30s after startup
    setTimeout(() => harvestGroupContacts().catch(err => console.error('[startup:harvestGroupContacts] Unhandled error:', err)), 30000);

    //client events and functions
    //decalre variables that work with client here
    // clientOn dispatches on its first argument and imports `client` itself.
    // These previously passed the client as arg1 ("clientOn(client, ...)"), so
    // neither branch matched and no handler was ever attached.
    clientOn("message");
    clientOn("group-join");
    clientOn("group-leave");
  });
});
module.exports = timeDelay;
