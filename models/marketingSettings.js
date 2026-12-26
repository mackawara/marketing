const mongoose = require("mongoose");

// Settings changed from WhatsApp, kept here so they survive a restart:
// "paused" (boolean) and "channel" ({ id, link }).
const marketingSettingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: mongoose.Schema.Types.Mixed,
});

module.exports = mongoose.model("marketingSettings", marketingSettingSchema);
