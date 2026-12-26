// One marketing job at a time. They share a single Chromium page, and a group
// run lasts long enough for a Status post to come due in the middle of it.
let queue = Promise.resolve();
const waiting = new Set();

/**
 * Runs `fn` once the jobs ahead of it have finished. A job that is already
 * queued or running is not added twice.
 */
const runJob = (name, fn) => {
  if (waiting.has(name)) {
    return Promise.resolve({ skipped: `${name} is already running` });
  }
  waiting.add(name);

  const result = queue.then(fn).finally(() => waiting.delete(name));
  queue = result.catch(() => {});
  return result;
};

module.exports = { runJob };
