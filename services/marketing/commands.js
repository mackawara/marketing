// Marketing commands, sent to the bot from the admin number (config.ME).
const config = require('../../config');
const { PACES, DEFAULT_PACE, GROUP_MIX } = require('../../config/marketing');
const { PRODUCTS } = require('../../adverts');
const { client } = require('../../config/wwebjsConfig');
const { advertService } = require('../advertServices');
const { composeStatus, postStatus } = require('../statusService');
const channelService = require('../channel.service');
const drive = require('../googleDrive');
const store = require('./store');
const { availablePosts, compose, productOf } = require('./compose');
const { runJob } = require('./jobs');
const { choosePost, localHour, paceOf } = require('./planner');
const { send } = require('./publish');
const { composeReport } = require('./report');

const HELP = `*Marketing commands*

groups: list groups and how often each gets a post
group 4 on | daily | weekly | off: change group 4
preview group | status | channel: send the next post to you only
post groups | status | channel: post now
channels: list your channels
channel use 2: post to channel 2
channel-create: make a new channel
media: which Drive pictures match which product
marketing report: the last 7 days
marketing pause | resume: stop or restart all posting`;

const listGroups = async () => {
  const groups = await store.getGroups();
  if (groups.length === 0) return 'No groups yet. A group is added when the bot sees a message in it.';

  const line = (group) => {
    const pace = paceOf(group);
    const last = group.lastAdAt ? `, last post ${new Date(group.lastAdAt).toISOString().slice(0, 10)}` : '';
    const note = pace === 'off' && group.adNote ? ` (${group.adNote})` : '';
    return `${group.position}. ${pace === 'off' ? '⛔' : '✅'} ${group.name}: ${pace}${note}${last}`;
  };
  return `*Groups*\n\n${groups.map(line).join('\n')}\n\nChange one with: group 4 on | daily | weekly | off`;
};

const setGroup = async (position, pace) => {
  const group = (await store.getGroups()).find((g) => g.position === Number(position));
  if (!group) return `There is no group ${position}. Send "groups" for the list.`;

  const adPace = pace === 'on' ? DEFAULT_PACE : pace;
  await store.setGroupPace(group.id, adPace, adPace === 'off' ? 'turned off by you' : null);
  if (adPace === 'off') return `⛔ ${group.name} will get no more posts.`;
  const days = PACES[adPace];
  return `✅ ${group.name} will get one post ${days === 1 ? 'a day' : `every ${days} days`}.`;
};

const listMedia = async () => {
  const files = await drive.getMediaFiles();
  if (files.length === 0) return 'No pictures found in the Google Drive folder.';

  const names = (product) =>
    files
      .filter((file) => productOf(file) === product)
      .map((file) => file.path)
      .join(', ');
  const lines = Object.entries(PRODUCTS).map(([key, product]) => `*${product.label}*: ${names(key) || 'none'}`);
  const unmatched = names(null);
  if (unmatched) {
    lines.push(
      `*No product*: ${unmatched}`,
      'These are only used as Status posters. To use them with adverts too, put the product in the file name (toner-1.jpg) or move them into a folder with its name (Toner).',
    );
  }
  return lines.join('\n\n');
};

const describeChannels = (channels, currentId) =>
  channels
    .map((channel, i) => {
      const role = channel.channelMetadata?.membershipType;
      const current = channel.id._serialized === currentId ? ' ✅ posting here' : '';
      return `${i + 1}. ${channel.name}${role ? ` (${role})` : ''}${current}`;
    })
    .join('\n');

const listChannels = async () => {
  const channels = await client.getChannels();
  if (channels.length === 0) return 'This number has no channels yet. Send "channel-create" to make one.';
  const { id } = await channelService.getChannel();
  return `*Channels*\n\n${describeChannels(channels, id)}\n\nChoose one you own with: channel use 1`;
};

const useChannel = async (position) => {
  const channel = (await client.getChannels())[Number(position) - 1];
  if (!channel) return `There is no channel ${position}. Send "channels" for the list.`;

  // Channels we only follow are in the same list.
  const role = String(channel.channelMetadata?.membershipType || '').toLowerCase();
  if (role && !['owner', 'admin'].includes(role)) return `You can't post to ${channel.name}: you only follow it.`;

  await channelService.useChannel(channel.id._serialized, channel.channelMetadata?.inviteLink);
  return `✅ Channel posts will go to ${channel.name}.`;
};

// The slot that suits the time of day the command is sent.
const statusSlot = () => {
  const hour = localHour(new Date());
  if (hour < 10) return 'tip';
  return hour < 15 ? 'poster' : 'offer';
};

const preview = async (surface) => {
  let message;
  if (surface === 'status') {
    message = await composeStatus(statusSlot());
  } else if (surface === 'channel') {
    message = await channelService.composeNext();
  } else {
    const { link } = await channelService.getChannel();
    // A group that has had nothing yet, so this shows an offer.
    const history = { total: 0, lastUsed: new Map(), lastProduct: null };
    message = await compose(choosePost(availablePosts('group', link), GROUP_MIX, history), 'group', link);
  }
  await send(config.ME, message);
  return null; // the preview is the reply
};

const POST_NOW = {
  groups: () => runJob('groups', advertService),
  status: () => runJob('status-now', () => postStatus(statusSlot())),
  channel: () => runJob('channel', () => channelService.postNext()),
};

const postNow = async (surface) => {
  if (await store.isPaused()) return 'Marketing is paused. Send "marketing resume" first.';

  // Not awaited: a group run takes up to an hour.
  POST_NOW[surface]()
    .then((result) =>
      send(config.ME, {
        text: result.skipped
          ? `Nothing posted to ${surface}: ${result.skipped}.`
          : `✅ Posted to ${surface}: sent ${result.sent}${result.failed ? `, failed ${result.failed}` : ''}.`,
      }),
    )
    .catch(async (err) => {
      console.error(`[commands] post ${surface} failed:`, err);
      await send(config.ME, { text: `❌ Could not post to ${surface}: ${err.message}` }).catch(() => {});
    });
  return surface === 'groups' ? 'Posting to the groups that are due. I’ll message you when it’s done.' : null;
};

const setPaused = async (paused) => {
  await store.setSetting('paused', paused);
  return paused
    ? '⏸️ All marketing posts are paused. Staff reminders still run. Send "marketing resume" to restart.'
    : '▶️ Marketing posts are back on.';
};

const COMMANDS = [
  [/^(marketing|marketing help)$/, () => HELP],
  [/^marketing pause$/, () => setPaused(true)],
  [/^marketing resume$/, () => setPaused(false)],
  [/^marketing report$/, () => composeReport()],
  [/^groups$/, listGroups],
  [/^group (\d+) (on|normal|daily|weekly|off)$/, setGroup],
  [/^media$/, listMedia],
  [/^channels$/, listChannels],
  [/^channel use (\d+)$/, useChannel],
  [/^preview (group|status|channel)s?$/, preview],
  [/^post (groups|status|channel)$/, postNow],
  [/^broadcast$/, () => postNow('groups')], // the original name for "post groups"
];

/**
 * Runs a marketing command and replies to the admin.
 * @returns {Promise<boolean>} false when the text is not one of ours
 */
const handleMarketingCommand = async (body) => {
  const text = (body || '').trim().toLowerCase().replace(/\s+/g, ' ');

  for (const [pattern, run] of COMMANDS) {
    const match = pattern.exec(text);
    if (!match) continue;

    let reply;
    try {
      reply = await run(...match.slice(1));
    } catch (err) {
      console.error(`[commands] "${text}" failed:`, err);
      reply = `❌ "${text}" failed: ${err.message}`;
    }
    if (reply) await send(config.ME, { text: reply });
    return true;
  }
  return false;
};

module.exports = { handleMarketingCommand };
