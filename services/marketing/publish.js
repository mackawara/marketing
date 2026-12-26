const { safeSendMessage } = require('../safeSend');
const store = require('./store');

// Sends without recording anything. Used for previews to the admin.
const send = async (chatId, { text, media }, options = {}) => {
  // linkPreview off: WhatsApp's preview of a wa.me link is a generic card that
  // pushes our own wording down the screen.
  const sendOptions = { linkPreview: false, waitUntilMsgSent: true, ...options };
  const sent = media
    ? await safeSendMessage(chatId, media, { ...sendOptions, caption: text })
    : await safeSendMessage(chatId, text, sendOptions);

  // whatsapp-web.js does not throw for a chat it can't find (it returns
  // nothing) or a message WhatsApp refused (ack -1).
  if (!sent || sent.ack === -1) throw new Error('WhatsApp did not accept the message');
  return sent;
};

// Sends and records it, so rotation, limits and the report all see it.
const publish = async (surface, target, message, options) => {
  await send(target, message, options);
  await store.logPost({
    surface,
    target,
    postId: message.postId,
    kind: message.kind,
    product: message.product,
    mediaId: message.mediaId || null,
  });
};

module.exports = { send, publish };
