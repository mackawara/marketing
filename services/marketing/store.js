// All database access for the marketing jobs.
const groupsModel = require('../../models/busContacts');
const MarketingPost = require('../../models/marketingPosts');
const MarketingSetting = require('../../models/marketingSettings');
const MarketingEnquiry = require('../../models/marketingEnquiries');
const { EXCLUDED_GROUPS } = require('../../config/marketing');

// --- Groups -----------------------------------------------------------------

// In the order they were added, so a group keeps its number in the admin's
// "groups" list. Older data can hold the same group twice, hence the Map.
const getGroups = async () => {
  const rows = await groupsModel.find({ serialisedNumber: /@g\.us$/ }).sort({ _id: 1 }).lean();
  const unique = new Map();
  for (const row of rows) {
    if (EXCLUDED_GROUPS.includes(row.serialisedNumber) || unique.has(row.serialisedNumber)) continue;
    unique.set(row.serialisedNumber, row);
  }
  return [...unique.values()].map((row, i) => ({
    ...row,
    id: row.serialisedNumber,
    name: row.notifyName || row.group || row.serialisedNumber,
    position: i + 1,
  }));
};

// Returns true the first time a group is seen. New groups start switched off.
const addGroup = async ({ id, name, number }) => {
  const result = await groupsModel.updateOne(
    { serialisedNumber: id },
    {
      $setOnInsert: {
        notifyName: name,
        group: name,
        number,
        date: new Date().toISOString().slice(0, 10),
        adPace: 'off',
        adNote: 'new, waiting for you',
      },
    },
    { upsert: true },
  );
  return result.upsertedCount === 1;
};

const setGroupPace = (id, adPace, adNote = null) =>
  groupsModel.updateMany({ serialisedNumber: id }, { $set: { adPace, adNote, adFailures: 0 } });

const markGroupPosted = (id, at = new Date()) =>
  groupsModel.updateMany({ serialisedNumber: id }, { $set: { lastAdAt: at, adFailures: 0 } });

const addGroupFailure = async (id) => {
  await groupsModel.updateMany({ serialisedNumber: id }, { $inc: { adFailures: 1 } });
  const row = await groupsModel.findOne({ serialisedNumber: id }).lean();
  return row?.adFailures || 0;
};

// --- Post history -----------------------------------------------------------

const logPost = (entry) => MarketingPost.create(entry);

// What this target has had from adverts.js. Forwards and posters are left out:
// they are not part of the rotation.
const getHistory = async (surface, target) => {
  const rows = await MarketingPost.aggregate([
    { $match: { surface, target, kind: { $in: ['offer', 'tip', 'follow'] } } },
    { $sort: { sentAt: 1 } },
    { $group: { _id: '$postId', count: { $sum: 1 }, last: { $last: '$sentAt' }, product: { $last: '$product' } } },
    { $sort: { last: -1 } },
  ]);
  return {
    total: rows.reduce((sum, row) => sum + row.count, 0),
    lastUsed: new Map(rows.map((row) => [row._id, row.last])),
    lastProduct: rows[0]?.product || null,
  };
};

const getMediaLastUsed = async (surface) => {
  const rows = await MarketingPost.aggregate([
    { $match: { surface, mediaId: { $ne: null } } },
    { $group: { _id: '$mediaId', last: { $max: '$sentAt' } } },
  ]);
  return new Map(rows.map((row) => [row._id, row.last]));
};

const countPosts = async (since) => {
  const rows = await MarketingPost.aggregate([
    { $match: { sentAt: { $gte: since } } },
    { $group: { _id: '$surface', posts: { $sum: 1 }, targets: { $addToSet: '$target' } } },
  ]);
  return Object.fromEntries(rows.map((row) => [row._id, { posts: row.posts, targets: row.targets.length }]));
};

// --- Enquiries --------------------------------------------------------------

const logEnquiry = (code, surface) => MarketingEnquiry.create({ code, surface });

const countEnquiries = async (since) => {
  const rows = await MarketingEnquiry.aggregate([
    { $match: { receivedAt: { $gte: since } } },
    { $group: { _id: { code: '$code', surface: '$surface' }, count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } },
  ]);
  return rows.map((row) => ({ ...row._id, count: row.count }));
};

// --- Settings ---------------------------------------------------------------

const getSetting = async (key) => (await MarketingSetting.findOne({ key }).lean())?.value;

const setSetting = (key, value) =>
  MarketingSetting.updateOne({ key }, { $set: { value } }, { upsert: true });

const isPaused = async () => Boolean(await getSetting('paused'));

module.exports = {
  getGroups,
  addGroup,
  setGroupPace,
  markGroupPosted,
  addGroupFailure,
  logPost,
  getHistory,
  getMediaLastUsed,
  countPosts,
  logEnquiry,
  countEnquiries,
  getSetting,
  setSetting,
  isPaused,
};
