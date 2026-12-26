# WhatsApp marketing

How the bot advertises Venta Tech in groups, on Status and on the channel, and how to run it from your phone.

## What each place is for

| Place | Who sees it | Job | How often |
| --- | --- | --- | --- |
| Groups | People who joined for something else | Reach new people, and invite them to Status and the channel | One post every 2 days per group, Mon–Sat |
| Status | People who saved our number | Stay in mind with people who already know us | 3 a day: tip 07:30, poster 13:00, offer 19:00 |
| Channel | People who chose to follow us | Be useful, with an offer now and then | Tue, Thu, Sat at 10:30: two tips, then an offer |

Groups run at 12:30 and 17:30. Each run posts to at most 25 groups, with 45 to 120 seconds between them, and only to groups that are due. A weekly report goes to the admin on Mondays at 08:30. All times are Africa/Harare.

## Commands

Send these to the bot from the admin number (`ME`).

| Command | What it does |
| --- | --- |
| `marketing` | Lists the commands |
| `groups` | Lists groups with their number, pace and last post |
| `group 4 on` / `daily` / `weekly` / `off` | Changes how often group 4 gets a post (`on` = every 2 days) |
| `preview group` / `status` / `channel` | Sends the next post to you only |
| `post groups` / `status` / `channel` | Posts now. Groups that are not due are still skipped |
| `channel-create` | Makes a channel and starts posting to it |
| `channels`, `channel use 2` | Lists your channels, and chooses which one to post to |
| `media` | Shows which Drive pictures match which product |
| `marketing report` | The last 7 days |
| `marketing pause` / `resume` | Stops or restarts all posting. It stays paused through restarts |

`broadcast` still works and means `post groups`.

## Group rules

- A new group starts **off**. The bot messages the admin, who allows it with `group N on`.
- Groups that were already in the database stay **on**.
- If a member replies "stop" or "no adverts" to one of our posts, the group is turned off, the member gets a short reply, and the admin is told.
- A group where only admins can post is turned off, unless the bot is an admin there.
- A group is turned off after 3 failed posts in a row.
- Messages from the Wi-Fi chatbot (`VENTA_WIFI_CHATBOT`) are forwarded only to groups that are due, between 07:00 and 20:00, and count as that group's post.
- `EXCLUDED_GROUPS` in `config/marketing.js` are never posted to and don't appear in the list.

## Changing the messages

All wording is in `adverts.js`. Each post has a longer `text` (groups and channel) and a short `status`. The bot adds the chat link and address. Every group, the Status and the channel each work through the whole list before anything repeats, and that history is kept in MongoDB, so restarts don't reset it.

`npm test` checks the wording too: length, one link per message, known products.

## Pictures

An advert only gets a picture of its own product. The bot finds it by the name of the file, or of the folder it is in:

| Product | Words it looks for |
| --- | --- |
| Toner | toner, cartridge, printer |
| CCTV | cctv, camera |
| Wi-Fi | wifi, wi-fi, extender, router, starlink |
| Banners | banner, large format, poster |
| Flyers | flyer, flier, leaflet |

So `toner-hp.jpg` works, and so does any file in a folder called `Toner`. Pictures that match nothing are used only as Status posters. The list is reloaded at every restart.

## Seeing what works

Each post has a chat link such as `wa.me/263775231426?text=TONER-G`. When someone taps it, their first message is `TONER-G`: a toner enquiry from a group (`S` is Status, `C` is the channel). The weekly report counts them, without storing the phone number.

The bot can only count messages sent to the number it runs on. If that is not 0775231426, the report says so, and you'll see the codes in the shop's inbox instead.

## Where things are

| File | Contents |
| --- | --- |
| `adverts.js` | The messages |
| `config/marketing.js` | Pace, limits, mix of offers and tips, excluded groups |
| `services/marketing/schedule.js` | The timetable |
| `services/advertServices.js`, `statusService.js`, `channel.service.js` | Posting to groups, Status and the channel |
| `services/marketing/` | Choosing, composing, sending, recording, commands, report |

New collections: `marketingposts`, `marketingsettings`, `marketingenquiries`. Group rows in `bizgroups` gain `adPace`, `adNote`, `lastAdAt` and `adFailures`. There is no migration, and the previous version ignores the new fields, so reverting is safe.

No new environment variables are needed. `CHANNEL_ID` still works, and `CHANNEL_LINK` can be set beside it; a channel chosen from WhatsApp takes priority over both.

## Known limits

- WhatsApp does not allow automated or bulk messaging from ordinary accounts, and this bot uses an unofficial library. Fewer, more relevant posts lower the risk of a ban but don't remove it.
- Posting to a real group, Status and channel can only be checked on the live account. Use the `preview` commands first, then `post status` and `post channel`.
- Someone who types "stop" without replying to one of our posts is not noticed.
