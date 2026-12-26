const { client, MessageMedia } = require("../config/wwebjsConfig");
const config = require("../config");
const { CHANNEL_MIX } = require("../config/marketing");
const store = require("./marketing/store");
const { availablePosts, compose } = require("./marketing/compose");
const { choosePost } = require("./marketing/planner");
const { publish } = require("./marketing/publish");

/**
 * Default channel description. It should promise what adverts.js delivers.
 */
const DEFAULT_TECH_DESCRIPTION = "Practical tips on printers and toner, Wi-Fi, CCTV and printing for your business, plus our latest offers. From Venta Tech, Shop 1, TM Pick n Pay Mall, Hwange. WhatsApp 0775231426.";

/**
 * Service to manage WhatsApp Channels
 */
const channelService = {
  /**
   * Reusable function to create a new channel
   * @param {string} title - The name of the channel (e.g., "Venta Tech Tips & Offers")
   * @param {Object} options - Additional options for the channel
   * @param {string} [options.description] - The description of the channel (defaults to tech description)
   * @returns {Promise<object|string>} - The result of the channel creation
   */
  async createChannel(title, options = {}) {
    // Use default tech description if none provided
    if (!options.description) {
      options.description = DEFAULT_TECH_DESCRIPTION;
    }
    try {
      console.log(`Attempting to create channel: ${title}`);
      const result = await client.createChannel(title, options);
      console.log("Channel creation result:", result);
      
      if (typeof result === "string") {
        console.error("Failed to create channel:", result);
        return result;
      }

      console.log("Channel created successfully:", result.nid._serialized);
      
      // Add config.ME as admin to the channel
      try {
        const channelId = result.nid._serialized;
        const clientInfo = await client.info;
        const clientNumber = clientInfo.wid._serialized;
        
        // If config.ME is different from the client's number, send admin invite
        if (config.ME && config.ME !== clientNumber) {
          await client.sendChannelAdminInvite(config.ME, channelId, {});
          console.log(`Admin invite sent to ${config.ME}`);
        } else {
          console.log(`Channel creator ${clientNumber} is automatically the owner`);
        }
      } catch (adminError) {
        console.error("Could not add admin to channel:", adminError.message);
      }
      
      return result;
    } catch (error) {
      console.error("Error in createChannel:", error);
      throw error;
    }
  },

  /**
   * Update channel details like description or profile picture
   * @param {string} channelId 
   * @param {Object} updates - { description, title, profilePicPath }
   */
  async updateChannel(channelId, updates = {}) {
    try {
      const channel = await client.getChatById(channelId);
      
      if (updates.title) await channel.setSubject(updates.title);
      if (updates.description) await channel.setDescription(updates.description);
      if (updates.profilePicPath) {
        const media = MessageMedia.fromFilePath(updates.profilePicPath);
        await channel.setProfilePicture(media);
      }
      
      return true;
    } catch (error) {
      console.error("Error updating channel:", error);
      throw error;
    }
  },

  /**
   * The channel we post to. The one saved from WhatsApp ("channel-create" or
   * "channel use") wins over .env, so it can be changed without server access.
   * @returns {Promise<{id: ?string, link: ?string}>}
   */
  async getChannel() {
    const saved = await store.getSetting("channel");
    if (saved?.id) return saved;
    return { id: config.CHANNEL_ID || null, link: config.CHANNEL_LINK || null };
  },

  /**
   * Saves the channel to post to.
   */
  async useChannel(id, link) {
    await store.setSetting("channel", { id, link: link || null });
  },

  /**
   * Builds the next post for the channel from adverts.js
   */
  async composeNext() {
    const { id, link } = await channelService.getChannel();
    const history = await store.getHistory("channel", id);
    const post = choosePost(availablePosts("channel", link), CHANNEL_MIX, history);
    return compose(post, "channel", link);
  },

  /**
   * Publishes the next post to the channel
   */
  async postNext() {
    const { id } = await channelService.getChannel();
    if (!id) {
      console.warn("[channel] No channel set up yet. Send channel-create from the admin number.");
      return { skipped: "no channel is set up yet. Send channel-create to make one" };
    }

    const message = await channelService.composeNext();
    await publish("channel", id, message);
    console.log(`[channel] Posted ${message.postId}.`);
    return { sent: 1, postId: message.postId };
  }
};

module.exports = channelService;
