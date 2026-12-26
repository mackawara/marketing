// The numbers behind the WhatsApp marketing: how often, how fast, what mix.
// The reasons for these values are in docs/whatsapp-marketing.md.
module.exports = {
  TIMEZONE: 'Africa/Harare',

  // The number customers are asked to message (wa.me needs international format).
  SHOP_NUMBER: '263775231426',

  // Days between posts to the same group. Set per group from WhatsApp with
  // "group 4 daily". Groups without a pace of their own use DEFAULT_PACE.
  PACES: { daily: 1, normal: 2, weekly: 7 },
  DEFAULT_PACE: 'normal',

  // Groups still due after this many are picked up by the next run.
  GROUPS_PER_RUN: 25,
  // Random wait between two groups.
  GROUP_GAP_SECONDS: { min: 45, max: 120 },
  // Forwards arrive whenever the chatbot sends them, so they need their own
  // limits. Scheduled posts already have sensible times. Hours are 24h local.
  FORWARD_HOURS: { from: 7, to: 20 },

  // Each group or channel works through its list in order, then starts again.
  GROUP_MIX: ['offer', 'tip', 'offer', 'follow'],
  CHANNEL_MIX: ['tip', 'tip', 'offer'],

  // Background of a Status that has no picture. WhatsApp shows white text on it.
  STATUS_COLOUR: '#A30000',

  // Never advertised to, whatever the admin commands say.
  EXCLUDED_GROUPS: [
    // The work group. This was mistyped with an extra digit
    // (1203632664192319114) in b01a876, so it was not being excluded.
    '120363266412319114@g.us',
    process.env.VENTAGROUP,
  ].filter(Boolean),
};
