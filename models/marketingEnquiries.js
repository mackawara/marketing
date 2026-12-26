const mongoose = require("mongoose");

// Someone tapped a chat link in one of our posts and sent the message. No phone
// number is stored: the report only needs to know which posts bring enquiries.
const marketingEnquirySchema = new mongoose.Schema({
  code: { type: String, required: true }, // TONER, CCTV, ... from adverts.js
  surface: { type: String, enum: ["group", "status", "channel"], required: true },
  receivedAt: { type: Date, default: Date.now },
});

marketingEnquirySchema.index({ receivedAt: -1 });

module.exports = mongoose.model("marketingEnquiries", marketingEnquirySchema);
