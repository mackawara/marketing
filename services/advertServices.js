const timeDelay = require('../UTILS/timeDelay');
const { client } = require('../config/wwebjsConfig');
const config = require('../config');
const { GROUPS_PER_RUN, GROUP_GAP_SECONDS, GROUP_MIX, FORWARD_HOURS } = require('../config/marketing');
const channelService = require('./channel.service');
const store = require('./marketing/store');
const { availablePosts, compose } = require('./marketing/compose');
const { choosePost, dueGroups, localHour } = require('./marketing/planner');
const { publish } = require('./marketing/publish');

// A run where every send fails means the session is dead: stop rather than
// grind through the whole list against a broken client.
const MAX_CONSECUTIVE_FAILURES = 5;
// A group that keeps failing has usually removed us.
const MAX_GROUP_FAILURES = 3;

const waitBetweenGroups = () => {
  const { min, max } = GROUP_GAP_SECONDS;
  return timeDelay((min + Math.random() * (max - min)) * 1000);
};

const notifyAdmin = async (text) => {
  try {
    await client.sendMessage(config.ME, text);
  } catch (err) {
    console.error('[groups] Could not notify admin:', err.message);
  }
};

// Announcement-only groups accept messages from admins and nobody else.
const isClosedToUs = (chat) => {
  if (!chat.isReadOnly) return false;
  const me = client.info?.wid?._serialized;
  const self = (chat.participants || []).find((p) => p.id._serialized === me);
  return !(self?.isAdmin || self?.isSuperAdmin);
};

/**
 * Works through the groups that are due, one at a time.
 *
 * @param {object[]} groups
 * @param {(group: object) => Promise<void>} sendTo - sends and records one post
 */
const sendToGroups = async (groups, sendTo) => {
  const result = { sent: 0, failed: 0, turnedOff: [], stopped: null };
  const failures = [];
  let consecutiveFailures = 0;

  for (const [i, group] of groups.entries()) {
    if (await store.isPaused()) {
      result.stopped = 'marketing was paused';
      break;
    }

    try {
      const chat = await client.getChatById(group.id);
      if (!chat) throw new Error('group not found');

      if (isClosedToUs(chat)) {
        await store.setGroupPace(group.id, 'off', 'only admins can post');
        result.turnedOff.push(`${group.name}: only admins can post`);
        continue;
      }

      await sendTo(group);
      await store.markGroupPosted(group.id);
      result.sent++;
      consecutiveFailures = 0;
    } catch (err) {
      result.failed++;
      consecutiveFailures++;
      failures.push(group);
      console.error(`[groups] Failed to post to ${group.name} (${group.id}):`, err.message);

      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        result.stopped = `${consecutiveFailures} sends failed in a row`;
        break;
      }
    }

    if (i < groups.length - 1) await waitBetweenGroups();
  }

  // Only count a failure against a group when others worked in the same run.
  // Otherwise a dead session would switch off groups that are fine.
  if (result.sent > 0 && consecutiveFailures < MAX_CONSECUTIVE_FAILURES) {
    for (const group of failures) {
      if ((await store.addGroupFailure(group.id)) >= MAX_GROUP_FAILURES) {
        await store.setGroupPace(group.id, 'off', `${MAX_GROUP_FAILURES} failed posts, are we still in it?`);
        result.turnedOff.push(`${group.name}: ${MAX_GROUP_FAILURES} posts in a row failed`);
      }
    }
  }

  console.log(`[groups] Sent ${result.sent}, failed ${result.failed}, turned off ${result.turnedOff.length}.`);
  if (result.turnedOff.length > 0 || result.stopped) {
    await notifyAdmin(
      [
        `⚠️ *Group posts:* sent ${result.sent}, failed ${result.failed}.`,
        result.stopped && `Stopped early: ${result.stopped}.`,
        result.turnedOff.length > 0 && `Turned off:\n${result.turnedOff.map((line) => `• ${line}`).join('\n')}`,
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }
  return result;
};

// Sends every group that is due the post it has gone longest without.
const advertService = async () => {
  const groups = dueGroups(await store.getGroups()).slice(0, GROUPS_PER_RUN);
  if (groups.length === 0) {
    console.log('[groups] No groups are due a post.');
    return { skipped: 'no groups are due a post' };
  }

  const { link } = await channelService.getChannel();
  const posts = availablePosts('group', link);
  const usedInRun = new Map();
  const composed = new Map(); // so each picture is downloaded once per run

  return sendToGroups(groups, async (group) => {
    const post = choosePost(posts, GROUP_MIX, await store.getHistory('group', group.id), usedInRun);
    if (!composed.has(post.id)) composed.set(post.id, await compose(post, 'group', link));
    await publish('group', group.id, composed.get(post.id));
    usedInRun.set(post.id, (usedInRun.get(post.id) || 0) + 1);
  });
};

// Passes on a message from the Venta Wi-Fi chatbot. It counts as that group's
// post, so a forward and an advert never land in the same group together.
const forwardToGroups = async (msg) => {
  const hour = localHour(new Date());
  if (hour < FORWARD_HOURS.from || hour >= FORWARD_HOURS.to) {
    await notifyAdmin(
      `The Wi-Fi chatbot message was not forwarded: it came outside ${FORWARD_HOURS.from}:00–${FORWARD_HOURS.to}:00.`,
    );
    return { skipped: 'outside posting hours' };
  }
  if (await store.isPaused()) return { skipped: 'marketing is paused' };

  const all = await store.getGroups();
  const groups = dueGroups(all).slice(0, GROUPS_PER_RUN);
  const result = await sendToGroups(groups, async (group) => {
    await msg.forward(group.id);
    await store.logPost({ surface: 'group', target: group.id, postId: 'forward', kind: 'forward' });
  });
  await notifyAdmin(
    `Wi-Fi chatbot message forwarded to ${result.sent} of ${all.length} groups. The rest are off or had a post recently.`,
  );
  return result;
};

// "Stop", "no adverts please", "remove your ads" in reply to one of our posts.
const STOP_REQUEST =
  /^\s*(please\s+)?stop\b|\b(no|stop|remove)\s+(more\s+|your\s+|the\s+|these\s+|posting\s+|sending\s+)*(ads?|adverts?|advertising|advertisements?|spam(ming)?)\b/i;

// Anyone in the group can ask, not just its admins. Being reported by one
// annoyed member costs more than losing one group. Returns true if handled.
const handleStopRequest = async (msg, chat) => {
  if (!msg.hasQuotedMsg || !STOP_REQUEST.test(msg.body || '')) return false;
  const quoted = await msg.getQuotedMessage();
  if (!quoted?.fromMe) return false;

  const id = chat.id._serialized;
  const group = (await store.getGroups()).find((g) => g.id === id);
  if (!group || group.adPace === 'off') return false;

  await store.setGroupPace(id, 'off', 'a member asked us to stop');
  await msg.reply('Understood. We’ve stopped posting adverts in this group.');
  await notifyAdmin(
    `🛑 Adverts turned off in *${group.name}*. A member replied: "${msg.body}"\n\nTo undo it, send: group ${group.position} on`,
  );
  return true;
};

module.exports = { advertService, forwardToGroups, handleStopRequest };
