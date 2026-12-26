const { STATUS_COLOUR } = require('../config/marketing');
const channelService = require('./channel.service');
const store = require('./marketing/store');
const { availablePosts, compose, composePoster } = require('./marketing/compose');
const { choosePost } = require('./marketing/planner');
const { publish } = require('./marketing/publish');

const STATUS_ID = 'status@broadcast';

const composeFromLibrary = async (kinds) => {
  const { link } = await channelService.getChannel();
  const posts = availablePosts('status', link).filter((post) => kinds.includes(post.kind));
  const post = choosePost(posts, null, await store.getHistory('status', STATUS_ID));
  return compose(post, 'status', link);
};

/**
 * Builds the Status for a slot of the day.
 * @param {'tip'|'poster'|'offer'} slot
 */
const composeStatus = async (slot) => {
  if (slot === 'poster') {
    // Without a picture from Drive the slot is still worth using.
    return (await composePoster('status')) || composeFromLibrary(['offer']);
  }
  return composeFromLibrary(slot === 'tip' ? ['tip', 'follow'] : ['offer']);
};

// Nobody is tagged. Status already reaches everyone who has saved our number,
// and tagging people who haven't is how the account gets reported.
const postStatus = async (slot) => {
  const message = await composeStatus(slot);
  await publish('status', STATUS_ID, message, message.media ? {} : { extra: { backgroundColor: STATUS_COLOUR } });
  console.log(`[status] Posted ${message.postId}.`);
  return { sent: 1, postId: message.postId };
};

module.exports = { composeStatus, postStatus };
