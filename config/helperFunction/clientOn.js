const { client } = require("../wwebjsConfig");
const config = require("../../config");
const timeDelay = require("../../UTILS/timeDelay");
const isProductEnquiry = require("../isProductEnquiry");
const { forwardToGroups, handleStopRequest } = require("../../services/advertServices");
const { harvestGroupContacts } = require("../../services/harvestContacts");
const channelService = require("../../services/channel.service");
const { STAFF_REMINDERS } = require("../../services/staffReminders");
const store = require("../../services/marketing/store");
const { handleMarketingCommand } = require("../../services/marketing/commands");
const { parseEnquiry } = require("../../services/marketing/compose");
const { runJob } = require("../../services/marketing/jobs");
const saveMediaToFile = require("../../UTILS/saveImages");
const fs = require("fs").promises;
const isGroup = (inputString) => {
  if (typeof inputString !== "string") {
    throw new Error("Input must be a string");
  }
  return inputString.slice(-5) === "@g.us";
};

const clientOn = async (arg1, arg2) => {
  try {
    const me = config.ME;
    const ventaWifiChatbot = config.VENTA_WIFI_CHATBOT;
    // let groupName, grpDescription;
    if (arg1 == "message") {
      client.on(`message`, async (msg) => {
        let chat;
        try {
          chat = await msg.getChat();
        } catch (err) {
          console.warn(
            `[clientOn] Skipping message — could not get chat: ${err.message}`,
          );
          return;
        }
        let contact;
        try {
          contact = await msg.getContact();
        } catch (err) {
          console.warn(
            `[clientOn] Skipping message — could not get contact: ${err.message}`,
          );
          return;
        }
        const msgBody = msg.body;
        //admin messages
        if (msg.from == me) {
          if (msg.hasMedia && msgBody.toLowerCase().includes("advert")) {
            const words = msg.body.trim().split(/\s+/);
            console.log(words);
            let uniqueName = words[1] || "image";

            const media = await msg.downloadMedia();

            saveMediaToFile(media, uniqueName);
          } else if (await handleMarketingCommand(msgBody)) {
            return;
          } else if (msg.body.toLowerCase() === "harvest") {
            await client.sendMessage(me, "🔍 Starting contact harvest...");
            harvestGroupContacts().catch((err) =>
              console.error("[clientOn:harvest] harvestGroupContacts failed:", err),
            );
          } else if (msg.body.toLowerCase().startsWith("remind ")) {
            // "remind standup" runs that reminder now — for testing a change or
            // re-sending one that failed, without waiting for its schedule.
            const name = (msg.body.trim().split(/\s+/)[1] || "").toLowerCase();
            const reminder = STAFF_REMINDERS.find((r) => r.name === name);
            if (!reminder) {
              await client.sendMessage(
                me,
                `Unknown reminder "${name}". Available: ${STAFF_REMINDERS.map((r) => r.name).join(", ")}`,
              );
            } else {
              reminder
                .run()
                .then((result) =>
                  client.sendMessage(
                    me,
                    result
                      ? `${reminder.name}: sent to ${result.sent}, failed for ${result.failed}.`
                      : `${reminder.name}: done.`,
                  ),
                )
                .catch((err) =>
                  console.error(`[clientOn:remind] ${reminder.name} failed:`, err),
                );
            }
          } else if (msg.body.toLowerCase() === "channel-create") {
            // Create channel only when admin triggers it
            try {
              if ((await channelService.getChannel()).id) {
                await client.sendMessage(
                  me,
                  '⚠️ A channel is already set up. Send "channels" to see it.',
                );
                return;
              }

              await client.sendMessage(
                me,
                `🚀 Creating ${config.CHANNEL_NAME}...`,
              );
              const result = await channelService.createChannel(
                config.CHANNEL_NAME,
              );

              if (typeof result === "string") {
                await client.sendMessage(
                  me,
                  `❌ Failed to create channel: ${result}`,
                );
              } else {
                await channelService.useChannel(
                  result.nid._serialized,
                  result.inviteLink,
                );
                await client.sendMessage(
                  me,
                  `✅ ${config.CHANNEL_NAME} is ready, and posts will go out there on schedule.\n\nShare this link so people can follow it: ${result.inviteLink}`,
                );
              }
            } catch (error) {
              await client.sendMessage(
                me,
                `❌ Error creating channel: ${error.message}`,
              );
            }
          }
        }
        if (msg.from == ventaWifiChatbot) {
          // Not awaited: it waits its turn behind any marketing job and then
          // takes a while, one group at a time.
          runJob(`forward:${msg.id._serialized}`, () => forwardToGroups(msg)).catch((err) =>
            console.error("[clientOn:forward] forwardToGroups failed:", err),
          );
        }

        const keywords = {
          businessKeywords: [
            "receipt book",
            "invoice books",
            "cartridges",
            "toner",
            "catridge",
            "ink cartridge",
            "printer cartridge",
            "Starlink",
          
            "camera",
            "internet",
            "Hp cartridge",
            "kyocera",
            "computer repairs",
            "photo shoot",
            "hard drives",
            "RAM",
            "cctv",
            "laptops",
            "computer",
            "starlink"  
          ],
        };

        if (chat.isGroup) {
          console.log(chat.id._serialized);
          try {
            // New groups are saved switched off: not every group the number is
            // in is a place to advertise.
            const isNew = await store.addGroup({
              id: chat.id._serialized,
              name: chat.name,
              number: chat.id.user,
            });
            const added =
              isNew && (await store.getGroups()).find((g) => g.id === chat.id._serialized);
            if (added) {
              await client.sendMessage(
                me,
                `🆕 New group: *${added.name}*\n\nIt gets no adverts until you allow it. If its rules permit them, send: group ${added.position} on`,
              );
            }

            if (await handleStopRequest(msg, chat)) return;
          } catch (err) {
            console.error(
              `[clientOn] Group handling failed for ${chat.id._serialized}:`,
              err.message,
            );
          }
          // NOTE: the keyword matching itself is unchanged (see F14) — it still
          // splits on spaces and compares case-sensitively, so multi-word
          // keywords cannot match. What changed here is the await: this ran
          // inside a synchronous forEach, so `isProductEnquiry(msgBody)` was a
          // Promise, which is always truthy — the AI's answer was discarded and
          // every single-word keyword hit alerted regardless.
          for (const word of msgBody.split(" ")) {
            if (!keywords.businessKeywords.includes(word)) continue;

            if (await isProductEnquiry(msgBody)) {
              await client.sendMessage(
                me,
                `Business keyword alert:\n ${msg.body} from Group ${chat.name} from ${msg.author}`,
              );
            }
            // One alert per message, not one per matching word.
            break;
          }
          //grpOwner = chat.owner.user;
        } else if (
          !chat.isGroup && // isgroupis not working
          !isGroup(msg.from) &&
          !msg.isStatus &&
          !msg.isGif &&
          !msg.hasMedia
        ) {
          // this is a message to the inbox whic could be an enquiry
          const enquiry = parseEnquiry(msgBody);
          if (enquiry) {
            store
              .logEnquiry(enquiry.code, enquiry.surface)
              .catch((err) => console.error("[clientOn] Could not record enquiry:", err.message));
          }
          try {
            await chat.markUnread();
          } catch (err) {
            console.warn(`[clientOn] markUnread failed: ${err.message}`);
          }
          // Was called without await, so it was a no-op that read like a delay.
          await timeDelay(3000);
          const inhouse = [process.env.ME, process.env.VENTA];
          const isInhouseNumber = inhouse.includes(chat.id) ? true : false;
          const number = await chat.getContact();

        /*   if (!isInhouseNumber) {
            const isEnquiry = await isProductEnquiry(msgBody);
            if (isEnquiry) {
              console.log(
                `Enquiry detected from ${chat.name} number ${number.id.user}`,
              );
              client.sendMessage(
                process.env.ME,
                `🛑*Enquiry*🛑:\n Hi,Please respond to this enquiry\n\n*${msg.body}*\n from ${chat.name} number ${number.id.user}`,
              );
              client.sendMessage(
                process.env.VENTAGROUP,
                `🛑*Enquiry*🛑:\n Please respond to this enquiry\n\n*${msg.body}*\n from ${chat.name} number ${number.id.user}`,
              );
            }
          } */
        }
      });
    }
    //run when group is joined
    else if (arg1 == "group-join") {
      client.on("group_join", (notification) => {
        console.log(
          `[clientOn] group_join in ${notification.chatId} — no action configured.`,
        );
        /*  client.sendMessage(
          notification.id.participant,
          `welcome to ${}}Here are the group rules for your convenience.... \n`
        )  */
        // notification.reply("User joined.");
      });
    }
    //run when group is left
    else if (arg1 == "group-leave") {
      client.on("group_leave", (notification) => {
        console.log(
          `[clientOn] group_leave in ${notification.chatId} — no action configured.`,
        );
      });
    } else {
      // Previously an unrecognised argument fell through and registered nothing
      // at all, silently. Say so instead.
      console.warn(
        `[clientOn] No handler registered — unrecognised event "${arg1}".`,
      );
    } /* else if (arg1 == 'before' && arg2 == 'after') {
    client.on('message_revoke_everyone', async (after, before) => {
      // Fired whenever a message is deleted by anyone (including you)
      console.log(after); // message after it was deleted.
      if (before) {
        console.log(before); // message before it was deleted.
      } else {
        client.sendMessage(me, `this message was deleted${before.body}`);
      }
    });
  } */
  } catch (err) {
    console.log(err);
  }
};

module.exports = clientOn;
