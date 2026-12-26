const mongoose = require("mongoose");

// One row per marketing message that WhatsApp accepted. Rotation reads this, so
// a restart (there is one every night) no longer resets who has seen what.
const marketingPostSchema = new mongoose.Schema({
  surface: { type: String, enum: ["group", "status", "channel"], required: true },
  // Group or channel id, or status@broadcast.
  target: { type: String, required: true },
  // An id from adverts.js, "poster" (a Drive picture on its own) or "forward".
  postId: { type: String, required: true },
  kind: { type: String, required: true },
  product: { type: String, default: null },
  // Google Drive file id, when a picture was sent.
  mediaId: { type: String, default: null },
  sentAt: { type: Date, default: Date.now },
});

marketingPostSchema.index({ surface: 1, target: 1, sentAt: -1 });

module.exports = mongoose.model("marketingPosts", marketingPostSchema);
