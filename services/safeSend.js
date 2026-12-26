const timeDelay = require('../UTILS/timeDelay');
const { client, restartClient } = require('../config/wwebjsConfig');

const isRetryableSendError = error => {
  const errorMessage = (error && error.message ? error.message : '').toLowerCase();
  return (
    errorMessage.includes('attempted to use detached frame') ||
    errorMessage.includes('execution context was destroyed') ||
    errorMessage.includes('target closed') ||
    errorMessage.includes('session closed') ||
    errorMessage.includes('promise was collected')
  );
};

// Retry in-process first. The previous version called restartClient() on the
// first transient error, and restartClient() ends in process.exit(1) — so
// attempts 2 and 3 were unreachable and one detached-frame blip on a single
// recipient killed the whole broadcast. A transient error is almost always one
// message, not one session, and a retry is far cheaper than a cold start.
const safeSendMessage = async (chatId, payload, options = {}, maxRetries = 3) => {
  let lastError;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await client.sendMessage(chatId, payload, options);
    } catch (error) {
      lastError = error;

      if (!isRetryableSendError(error)) {
        throw error;
      }

      console.warn(
        `[safeSend] Transient send error (attempt ${attempt}/${maxRetries}) for ${chatId}: ${error.message}`
      );

      if (attempt < maxRetries) {
        await timeDelay(3000 * attempt);
      }
    }
  }

  // Only now is the session itself genuinely suspect.
  console.error(
    `[safeSend] ${maxRetries} consecutive transient failures for ${chatId} — escalating to client restart.`
  );
  await restartClient(`send-failed-after-${maxRetries}-attempts:${chatId}`);
  throw lastError;
};

module.exports = { safeSendMessage };
