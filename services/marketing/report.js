const config = require('../../config');
const { SHOP_NUMBER } = require('../../config/marketing');
const channelService = require('../channel.service');
const drive = require('../googleDrive');
const store = require('./store');
const { botNumber, productOf } = require('./compose');
const { paceOf } = require('./planner');
const { send } = require('./publish');

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const SURFACE_NAMES = { group: 'groups', status: 'Status', channel: 'the channel' };

const composeReport = async (now = new Date()) => {
  const since = new Date(now - WEEK_MS);
  const [posts, enquiries, groups, channel, paused, files] = await Promise.all([
    store.countPosts(since),
    store.countEnquiries(since),
    store.getGroups(),
    channelService.getChannel(),
    store.isPaused(),
    drive.getMediaFiles(),
  ]);
  const active = groups.filter((group) => paceOf(group) !== 'off');
  const lines = ['📊 *WhatsApp marketing, last 7 days*', ''];

  if (paused) lines.push('⏸️ Marketing is paused. Send "marketing resume" to restart it.', '');

  lines.push(
    `*Posts*`,
    `Groups: ${posts.group?.posts || 0} posts to ${posts.group?.targets || 0} groups (${active.length} of ${groups.length} are on)`,
    `Status: ${posts.status?.posts || 0}`,
    channel.id ? `Channel: ${posts.channel?.posts || 0}` : 'Channel: not set up. Send "channel-create".',
    '',
    '*Enquiries from our links*',
  );

  if (enquiries.length > 0) {
    lines.push(...enquiries.map((e) => `${e.code} from ${SURFACE_NAMES[e.surface]}: ${e.count}`));
  } else {
    lines.push('None counted.');
  }
  // The links open a chat with the shop. If the bot runs on another number it
  // never sees those messages, and "none" would be misleading.
  if (botNumber() && botNumber() !== SHOP_NUMBER) {
    lines.push(
      `⚠️ Links go to +${SHOP_NUMBER} but the bot runs on +${botNumber()}, so enquiries can't be counted here. Look for codes like TONER-G in that inbox.`,
    );
  }

  const waiting = groups.filter((group) => group.adNote === 'new, waiting for you');
  if (waiting.length > 0) {
    lines.push('', `🆕 New groups waiting for you: ${waiting.length}. Send "groups" to see them.`);
  }

  const unmatched = files.filter((file) => !productOf(file));
  if (files.length === 0) {
    lines.push('', '🖼️ No pictures found in Google Drive, so posts are going out as text.');
  } else if (unmatched.length > 0) {
    lines.push('', `🖼️ ${unmatched.length} of ${files.length} pictures don't name a product. Send "media" to see them.`);
  }

  return lines.join('\n');
};

const sendReport = async () => {
  await send(config.ME, { text: await composeReport() });
  return { sent: 1 };
};

module.exports = { composeReport, sendReport };
