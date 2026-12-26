const mongoose = require("mongoose");

const busGroupsSchema = new mongoose.Schema({
  date: {
    type: String,
    required: false,
  },
  product: { type: String, required: false },
  number: {
    type: String,
    required: false,
  },
  group: { type: String, required: false },
  notifyName: {
    type: String,
    required: false,
  },
  serialisedNumber: {
    type: String,
    required: true,
    // Was `Unique` (capital U). Mongoose ignores unknown schema keys, so no
    // index was ever built and duplicate group rows accumulated — which meant
    // advertService could broadcast to the same group more than once per run.
    // De-duplicate the collection before deploying or the index build fails.
    unique: true,
  },
  // How often this group gets a post: 'daily', 'normal', 'weekly' or 'off'
  // (config/marketing.js). Groups saved before this field existed have none and
  // are treated as 'normal'; new groups start 'off' until the admin allows them.
  adPace: { type: String, required: false },
  // Why adPace is 'off', shown in the admin's "groups" list.
  adNote: { type: String, required: false },
  lastAdAt: { type: Date, required: false },
  // Failed sends in a row. Reset by a successful one.
  adFailures: { type: Number, required: false },
});

const busGroupsModel = mongoose.model("bizGroups", busGroupsSchema);

module.exports = busGroupsModel;
