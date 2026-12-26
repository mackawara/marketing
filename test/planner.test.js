const test = require('node:test');
const assert = require('node:assert/strict');
const { choosePost, dueGroups, isDue, localHour } = require('../services/marketing/planner');

// Harare is UTC+2, so 22:30 UTC is already the next day there.
const at = (iso) => new Date(iso);
const history = (used = {}, extra = {}) => ({
  total: Object.keys(used).length,
  lastUsed: new Map(Object.entries(used).map(([id, iso]) => [id, at(iso)])),
  lastProduct: null,
  ...extra,
});

test('a group with no pace of its own gets a post every second day', () => {
  const group = { lastAdAt: at('2026-12-21T10:58:00Z') };
  assert.equal(isDue(group, at('2026-12-22T15:30:00Z')), false);
  // Less than 48 hours later, but the second day after.
  assert.equal(isDue(group, at('2026-12-23T10:30:00Z')), true);
});

test('daily and weekly groups follow their own pace', () => {
  const lastAdAt = at('2026-12-21T10:30:00Z');
  assert.equal(isDue({ adPace: 'daily', lastAdAt }, at('2026-12-21T15:30:00Z')), false);
  assert.equal(isDue({ adPace: 'daily', lastAdAt }, at('2026-12-22T10:30:00Z')), true);
  assert.equal(isDue({ adPace: 'weekly', lastAdAt }, at('2026-12-27T10:30:00Z')), false);
  assert.equal(isDue({ adPace: 'weekly', lastAdAt }, at('2026-12-28T10:30:00Z')), true);
});

test('a group that is off is never due', () => {
  assert.equal(isDue({ adPace: 'off' }), false);
  assert.equal(isDue({ adPace: 'off', lastAdAt: at('2020-01-01T00:00:00Z') }), false);
});

test('days and hours are counted in Harare time', () => {
  assert.equal(localHour(at('2026-12-21T22:30:00Z')), 0);
  const group = { adPace: 'daily', lastAdAt: at('2026-12-21T21:00:00Z') }; // 23:00 on the 21st
  assert.equal(isDue(group, at('2026-12-21T22:30:00Z')), true); // 00:30 on the 22nd
});

test('the group that has waited longest goes first', () => {
  const groups = [
    { id: 'recent', lastAdAt: at('2026-12-10T10:00:00Z') },
    { id: 'never' },
    { id: 'old', lastAdAt: at('2026-12-01T10:00:00Z') },
    { id: 'off', adPace: 'off' },
  ];
  assert.deepEqual(dueGroups(groups, at('2026-12-20T10:00:00Z')).map((g) => g.id), ['never', 'old', 'recent']);
});

const posts = [
  { id: 'a', kind: 'offer', product: 'toner' },
  { id: 'b', kind: 'offer', product: 'cctv' },
  { id: 'c', kind: 'offer', product: 'wifi' },
  { id: 't', kind: 'tip', product: 'wifi' },
];

test('the mix decides what kind of post comes next', () => {
  const mix = ['offer', 'tip'];
  assert.equal(choosePost(posts, mix, history()).kind, 'offer');
  assert.equal(choosePost(posts, mix, history({ a: '2026-12-01T10:00:00Z' })).kind, 'tip');
});

test('nothing repeats until everything has been used, then the oldest returns', () => {
  const used = { a: '2026-12-03T10:00:00Z', b: '2026-12-01T10:00:00Z' };
  assert.equal(choosePost(posts, ['offer'], history(used)).id, 'c');
  used.c = '2026-12-05T10:00:00Z';
  assert.equal(choosePost(posts, ['offer'], history(used)).id, 'b');
});

test('groups in the same run are spread across different posts', () => {
  const usedInRun = new Map([['a', 1], ['b', 1]]);
  assert.equal(choosePost(posts, ['offer'], history(), usedInRun).id, 'c');
});

test('the same product is not advertised twice in a row if there is a choice', () => {
  assert.equal(choosePost(posts, ['offer'], history({}, { lastProduct: 'toner' })).id, 'b');
});

test('any post will do when the mix asks for a kind that is not available', () => {
  assert.equal(choosePost(posts, ['follow'], history()).id, 'a');
  assert.equal(choosePost([], ['offer'], history()), null);
});
