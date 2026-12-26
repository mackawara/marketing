// Checks on the wording in adverts.js, so a mistake there fails here instead of
// going out to every group.
const test = require('node:test');
const assert = require('node:assert/strict');
const { PRODUCTS, posts } = require('../adverts');
const { composeText, parseEnquiry, productOf } = require('../services/marketing/compose');
const { client } = require('../config/wwebjsConfig');
const { GROUP_MIX, CHANNEL_MIX } = require('../config/marketing');

client.info = { wid: { user: '263775231426', _serialized: '263775231426@c.us' } };
const LINK = 'https://whatsapp.com/channel/abc';

test('every post has a unique id, a known product and somewhere to go', () => {
  assert.equal(new Set(posts.map((post) => post.id)).size, posts.length);
  for (const post of posts) {
    assert.ok(['offer', 'tip', 'follow'].includes(post.kind), post.id);
    assert.ok(post.text || post.status, `${post.id} has no wording`);
    if (post.kind !== 'follow') assert.ok(PRODUCTS[post.product], `${post.id} has an unknown product`);
  }
});

test('there is a post for every kind the mixes ask for', () => {
  const kinds = (field) => new Set(posts.filter((post) => post[field]).map((post) => post.kind));
  for (const kind of [...GROUP_MIX, ...CHANNEL_MIX]) assert.ok(kinds('text').has(kind), kind);
  for (const kind of ['offer', 'tip']) assert.ok(kinds('status').has(kind), kind);
});

test('every message fits WhatsApp, has one link and no leftover placeholders', () => {
  for (const post of posts) {
    for (const surface of ['group', 'status', 'channel']) {
      if (!(surface === 'status' ? post.status : post.text)) continue;
      const text = composeText(post, surface, null);
      const where = `${post.id} on ${surface}`;
      assert.ok(text.length <= 1024, `${where} is ${text.length} characters; a caption holds 1024`);
      if (surface === 'status') assert.ok(text.length <= 700, `${where} is too long for a Status`);
      assert.ok(!text.includes('{{') && !text.includes('undefined'), where);
      if (post.id !== 'follow-channel') assert.equal(text.match(/https:\/\//g).length, 1, where);
    }
  }
});

test('the chat link says which product and where it was seen', () => {
  const toner = posts.find((post) => post.id === 'toner-offer');
  assert.match(composeText(toner, 'group'), /wa\.me\/263775231426\?text=TONER-G/);
  assert.match(composeText(toner, 'status'), /TONER-S/);
  assert.deepEqual(parseEnquiry('TONER-G'), { code: 'TONER', surface: 'group' });
  assert.deepEqual(parseEnquiry(' cctv-s hello'), { code: 'CCTV', surface: 'status' });
  assert.equal(parseEnquiry('Do you sell toner?'), null);
  assert.equal(parseEnquiry(undefined), null);
});

test('the follow posts give the number that posts the Status, and the channel link', () => {
  const follow = posts.find((post) => post.id === 'follow-status');
  assert.match(composeText(follow, 'group', LINK), /Save \*0775231426\*/);
  assert.ok(composeText(follow, 'group', LINK).includes(LINK));
  assert.ok(!composeText(follow, 'group', null).includes('channel'));
  assert.ok(composeText(posts.find((post) => post.id === 'follow-channel'), 'status', LINK).includes(LINK));
});

test('pictures are matched to a product by file or folder name', () => {
  const match = (path) => productOf({ path });
  assert.equal(match('HP-Toner_01.jpg'), 'toner');
  assert.equal(match('Toner/IMG_2231.jpg'), 'toner');
  assert.equal(match('wi-fi extenders.png'), 'wifi');
  assert.equal(match('CCTV cameras poster.png'), 'cctv');
  assert.equal(match('flyer printing.png'), 'flyers');
  assert.equal(match('IMG-20260112-WA0004.jpg'), null);
});
