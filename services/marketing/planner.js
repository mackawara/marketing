// Decides who is due a post and which one they get. No WhatsApp or database
// access in here, so all of it can be tested directly.
const { TIMEZONE, PACES, DEFAULT_PACE } = require('../../config/marketing');

const DAY_MS = 24 * 60 * 60 * 1000;

// Whole days, counted on the local calendar. Comparing hours instead would let
// each run drift later: a group posted to at 12:58 is not 48 hours old at 12:30.
const localDay = (date) =>
  Date.parse(new Date(date).toLocaleDateString('en-CA', { timeZone: TIMEZONE })) / DAY_MS;

const localHour = (date) =>
  Number(new Date(date).toLocaleTimeString('en-GB', { timeZone: TIMEZONE, hour: '2-digit' }).slice(0, 2));

const paceOf = (group) => group.adPace || DEFAULT_PACE;

const isDue = (group, now = new Date()) => {
  const days = PACES[paceOf(group)];
  if (!days) return false; // 'off'
  if (!group.lastAdAt) return true;
  return localDay(now) - localDay(group.lastAdAt) >= days;
};

// Longest-waiting first, so nobody is starved when a run hits its limit.
const dueGroups = (groups, now = new Date()) =>
  groups
    .filter((group) => isDue(group, now))
    .sort((a, b) => new Date(a.lastAdAt || 0) - new Date(b.lastAdAt || 0));

/**
 * Picks the post this target has gone longest without.
 *
 * @param {object[]} posts - the posts that can be used on this surface
 * @param {?string[]} mix - the kinds to work through, e.g. ['tip', 'tip', 'offer'],
 *   or null when any of `posts` will do
 * @param {{total: number, lastUsed: Map<string, Date>, lastProduct: ?string}} history
 * @param {Map<string, number>} [usedInRun] - post id -> times used in this run.
 *   People are often in several of our groups; this stops them all getting the
 *   same message in the same half hour.
 * @returns {object|null}
 */
const choosePost = (posts, mix, history, usedInRun = new Map()) => {
  const ofKind = mix ? posts.filter((post) => post.kind === mix[history.total % mix.length]) : posts;
  const candidates = ofKind.length > 0 ? ofKind : posts;

  const rank = (post) => [
    Number(history.lastUsed.get(post.id) || 0),
    post.product && post.product === history.lastProduct ? 1 : 0,
    usedInRun.get(post.id) || 0,
  ];
  const compare = (a, b) => {
    const [x, y] = [rank(a), rank(b)];
    const i = x.findIndex((value, index) => value !== y[index]);
    return i === -1 ? 0 : x[i] - y[i];
  };

  return [...candidates].sort(compare)[0] || null;
};

module.exports = { localDay, localHour, paceOf, isDue, dueGroups, choosePost };
