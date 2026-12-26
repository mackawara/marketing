// The posting services against a fake WhatsApp client and an in-memory store.
const test = require('node:test');
const assert = require('node:assert/strict');

const settings = require('../config/marketing');
settings.GROUP_GAP_SECONDS.min = 0;
settings.GROUP_GAP_SECONDS.max = 0;

const { client, MessageMedia } = require('../config/wwebjsConfig');
const config = require('../config');
const drive = require('../services/googleDrive');
const store = require('../services/marketing/store');
const { advertService, forwardToGroups, handleStopRequest } = require('../services/advertServices');
const { postStatus } = require('../services/statusService');
const channelService = require('../services/channel.service');
const { handleMarketingCommand } = require('../services/marketing/commands');
const { MARKETING_SCHEDULE, runScheduled } = require('../services/marketing/schedule');
const { runJob } = require('../services/marketing/jobs');

config.ME = 'admin@c.us';
const BOT = '263775231426@c.us';

let groups, log, saved, sent, chats, refuse;

test.beforeEach(() => {
  groups = [];
  log = [];
  saved = {};
  sent = [];
  chats = {};
  refuse = new Set();

  client.info = { wid: { user: '263775231426', _serialized: BOT } };
  client.sendMessage = async (chatId, content, options) => {
    if (refuse.has(chatId)) return undefined; // what the library does for a missing chat
    sent.push({ chatId, content, options });
    return { ack: 1 };
  };
  client.getChatById = async (id) => (id in chats ? chats[id] : { isReadOnly: false });
  drive.getMediaFiles = async () => [];

  store.getGroups = async () => groups.map((group, i) => ({ name: group.id, position: i + 1, ...group }));
  store.setGroupPace = async (id, adPace, adNote) => Object.assign(groups.find((g) => g.id === id), { adPace, adNote });
  store.markGroupPosted = async (id) => Object.assign(groups.find((g) => g.id === id), { lastAdAt: new Date() });
  store.addGroupFailure = async (id) => {
    const group = groups.find((g) => g.id === id);
    group.adFailures = (group.adFailures || 0) + 1;
    return group.adFailures;
  };
  store.logPost = async (entry) => log.push({ ...entry, sentAt: new Date(Date.now() + log.length) });
  store.getHistory = async (surface, target) => {
    const rows = log.filter((row) => row.surface === surface && row.target === target && row.postId !== 'forward');
    return {
      total: rows.length,
      lastUsed: new Map(rows.map((row) => [row.postId, row.sentAt])),
      lastProduct: rows.at(-1)?.product || null,
    };
  };
  store.getMediaLastUsed = async () => new Map();
  store.getSetting = async (key) => saved[key];
  store.setSetting = async (key, value) => (saved[key] = value);
  store.isPaused = async () => Boolean(saved.paused);
});

const toGroups = () => sent.filter((message) => message.chatId.endsWith('@g.us'));

test('each due group gets one message, and a second run sends nothing', async () => {
  groups = [{ id: 'a@g.us' }, { id: 'b@g.us' }, { id: 'c@g.us', adPace: 'off' }];
  const result = await advertService();
  assert.equal(result.sent, 2);
  assert.deepEqual(toGroups().map((m) => m.chatId), ['a@g.us', 'b@g.us']);
  assert.notEqual(toGroups()[0].content, toGroups()[1].content);

  await advertService();
  assert.equal(toGroups().length, 2);
});

test('a run stops at its limit and the next one carries on from there', async () => {
  groups = Array.from({ length: settings.GROUPS_PER_RUN + 3 }, (_, i) => ({ id: `${i}@g.us` }));
  assert.equal((await advertService()).sent, settings.GROUPS_PER_RUN);
  assert.equal((await advertService()).sent, 3);
  assert.equal(new Set(toGroups().map((m) => m.chatId)).size, groups.length);
});

test('a group where only admins can post is turned off, unless we are one', async () => {
  groups = [{ id: 'closed@g.us' }, { id: 'ours@g.us' }];
  chats['closed@g.us'] = { isReadOnly: true, participants: [{ id: { _serialized: BOT }, isAdmin: false }] };
  chats['ours@g.us'] = { isReadOnly: true, participants: [{ id: { _serialized: BOT }, isAdmin: true }] };
  await advertService();
  assert.deepEqual(toGroups().map((m) => m.chatId), ['ours@g.us']);
  assert.equal(groups[0].adPace, 'off');
  assert.match(sent.find((m) => m.chatId === config.ME).content, /only admins can post/);
});

test('a refused message is not recorded, and three in a row turn the group off', async () => {
  groups = [{ id: 'gone@g.us' }, { id: 'ok@g.us', adPace: 'daily' }];
  refuse.add('gone@g.us');
  for (let run = 0; run < 3; run++) {
    groups[1].lastAdAt = null;
    await advertService();
  }
  assert.equal(log.filter((row) => row.target === 'gone@g.us').length, 0);
  assert.equal(groups[0].adPace, 'off');
  assert.notEqual(groups[1].adPace, 'off');
});

test('a dead session stops the run without blaming the groups', async () => {
  groups = Array.from({ length: 8 }, (_, i) => ({ id: `${i}@g.us` }));
  groups.forEach((group) => refuse.add(group.id));
  const result = await advertService();
  assert.equal(result.failed, 5);
  assert.match(result.stopped, /in a row/);
  assert.ok(groups.every((group) => !group.adFailures));
});

test('pausing stops a run that is already under way', async () => {
  groups = [{ id: 'a@g.us' }, { id: 'b@g.us' }];
  const send = client.sendMessage;
  client.sendMessage = async (...args) => {
    saved.paused = true;
    return send(...args);
  };
  assert.equal((await advertService()).sent, 1);
});

test('a post gets a picture of its own product, or none', async () => {
  const file = (id, path) => ({ id, path, filename: path, url: `https://drive.test/${id}` });
  drive.getMediaFiles = async () => [file('bad', 'toner-1.jpg'), file('good', 'toner-2.jpg'), file('w', 'wifi.jpg')];
  MessageMedia.fromUrl = async (url) =>
    // What Drive returns for an error, next to a real picture.
    url.endsWith('/bad')
      ? new MessageMedia('application/json', 'e30=')
      : new MessageMedia('image/jpeg', 'AAAA', url.split('/').pop());

  groups = [{ id: 'a@g.us' }, { id: 'b@g.us' }];
  await advertService();
  assert.deepEqual(log.map((row) => [row.product, row.mediaId]), [['toner', 'good'], ['banners', null]]);
  assert.match(toGroups()[0].options.caption, /TONER-G/);
  assert.equal(typeof toGroups()[1].content, 'string');

  sent = [];
  await postStatus('poster');
  assert.equal(sent[0].content.filename, 'good');
  assert.equal(log.at(-1).kind, 'poster');
});

test('Status tags nobody, and is only logged once it is sent', async () => {
  await postStatus('offer');
  assert.equal(sent[0].chatId, 'status@broadcast');
  assert.equal(sent[0].options.mentions, undefined);
  assert.equal(log[0].kind, 'offer');

  refuse.add('status@broadcast');
  await assert.rejects(postStatus('tip'));
  assert.equal(log.length, 1);
});

test('the channel gets two tips for every offer, and is skipped until it is set up', async () => {
  assert.match((await channelService.postNext()).skipped, /channel-create/);
  assert.equal(sent.length, 0);

  await channelService.useChannel('1@newsletter', 'https://whatsapp.com/channel/abc');
  for (let i = 0; i < 6; i++) await channelService.postNext();
  assert.deepEqual(log.map((row) => row.kind), ['tip', 'tip', 'offer', 'tip', 'tip', 'offer']);
  assert.equal(new Set(log.map((row) => row.postId)).size, 6);
});

test('a chatbot forward counts as the group’s post', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-21T10:00:00Z') });
  groups = [{ id: 'a@g.us' }, { id: 'b@g.us', lastAdAt: new Date() }, { id: 'c@g.us', adPace: 'off' }];
  const forwarded = [];
  await forwardToGroups({ forward: async (id) => forwarded.push(id) });
  assert.deepEqual(forwarded, ['a@g.us']);

  t.mock.timers.setTime(new Date('2026-12-24T01:00:00Z').getTime()); // 03:00 in Harare
  await forwardToGroups({ forward: async (id) => forwarded.push(id) });
  assert.equal(forwarded.length, 1);
});

test('a member can stop the adverts by replying to one', async () => {
  const chat = { id: { _serialized: 'a@g.us' } };
  const replies = [];
  const reply = (body, fromMe = true) => ({
    body,
    hasQuotedMsg: true,
    getQuotedMessage: async () => ({ fromMe }),
    reply: async (text) => replies.push(text),
  });

  for (const body of ['Stop', 'please stop', 'No adverts please', 'remove your ads', 'stop posting adverts here']) {
    groups = [{ id: 'a@g.us' }];
    assert.equal(await handleStopRequest(reply(body), chat), true, body);
    assert.equal(groups[0].adPace, 'off', body);
  }
  for (const msg of [reply('How much is this?'), reply('Do you stop at the mall?'), reply('stop', false)]) {
    groups = [{ id: 'a@g.us' }];
    assert.equal(await handleStopRequest(msg, chat), false, msg.body);
  }
  assert.equal(replies.length, 5);
});

test('admin commands change a group, and leave other messages alone', async () => {
  groups = [{ id: 'a@g.us' }, { id: 'b@g.us' }];
  assert.equal(await handleMarketingCommand('Group 2 OFF'), true);
  assert.equal(groups[1].adPace, 'off');
  await handleMarketingCommand('group 2 on');
  assert.equal(groups[1].adPace, 'normal');
  await handleMarketingCommand('group 9 off');
  assert.match(sent.at(-1).content, /no group 9/);
  assert.equal(await handleMarketingCommand('harvest'), false);
  assert.equal(await handleMarketingCommand('remind standup'), false);
});

test('a preview goes to the admin only and is not recorded', async () => {
  groups = [{ id: 'a@g.us' }];
  await channelService.useChannel('1@newsletter', null);
  for (const surface of ['group', 'status', 'channel']) await handleMarketingCommand(`preview ${surface}`);
  assert.deepEqual(sent.map((m) => m.chatId), Array(3).fill(config.ME));
  assert.equal(log.length, 0);
});

test('pause blocks scheduled posts and "post" commands', async () => {
  groups = [{ id: 'a@g.us' }];
  await handleMarketingCommand('marketing pause');
  const job = MARKETING_SCHEDULE.find((entry) => entry.name === 'groups');
  assert.match((await runScheduled(job)).skipped, /paused/);
  await handleMarketingCommand('post groups');
  assert.equal(toGroups().length, 0);
});

test('jobs run one at a time, and one failing does not block the next', async () => {
  const order = [];
  const first = runJob('one', async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    order.push('one');
    throw new Error('broken');
  });
  const second = runJob('two', async () => order.push('two'));
  assert.match((await runJob('two', async () => {})).skipped, /already/);
  await assert.rejects(first);
  await second;
  assert.deepEqual(order, ['one', 'two']);
});

test('every schedule is a valid cron expression', () => {
  const cron = require('node-cron');
  for (const job of MARKETING_SCHEDULE) assert.ok(cron.validate(job.schedule), job.name);
});
