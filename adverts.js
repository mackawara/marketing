// Every message the bot can post to groups, Status and the channel.
// Edit the wording here; nothing else in the code needs to change.
//
//   id       never reuse or rename: the post history is stored against it
//   product  a key of PRODUCTS, which decides the picture and the chat link
//   kind     'offer' (asks for the sale), 'tip' (useful on its own), or
//            'follow' (invites people to our own Status and channel)
//   text     used in groups and on the channel
//   status   short version for Status
//
// Leave out `text` or `status` and the post is not used there. The shop address
// and chat link are added when the post is sent, so don't type them here.

// `code` is what a customer sends when they tap a chat link: "TONER-G" means a
// toner enquiry from a group (S = Status, C = channel). `media` are the words
// looked for in Google Drive file and folder names to find a matching picture.
// Products are checked in this order, so the most specific words come first.
const PRODUCTS = {
  flyers: { code: 'FLYER', label: 'Flyer printing', media: ['flyer', 'flier', 'leaflet'] },
  toner: { code: 'TONER', label: 'Toner and printer cartridges', media: ['toner', 'cartridge', 'catridge', 'printer'] },
  cctv: { code: 'CCTV', label: 'CCTV installation', media: ['cctv', 'camera'] },
  wifi: { code: 'WIFI', label: 'Wi-Fi extenders and network equipment', media: ['wifi', 'wi fi', 'extender', 'router', 'starlink'] },
  banners: { code: 'BANNER', label: 'Banners and posters', media: ['banner', 'large format', 'poster'] },
};

const posts = [
  // --- Offers ---------------------------------------------------------------
  {
    id: 'toner-offer',
    product: 'toner',
    kind: 'offer',
    text: `🖨️ *Which toner cartridge fits your printer?*

📸 Send us your printer model or a photo of the label on your old cartridge. We’ll match it to the right toner and send you the price.

We supply cartridges for HP, Canon, Kyocera, Ricoh, Xerox and more.`,
    status: `🖨️ *Need toner?*

Send us your printer model or a photo of your old cartridge. We’ll reply with the right toner and the price.`,
  },
  {
    id: 'banners-offer',
    product: 'banners',
    kind: 'offer',
    text: `🎨 *Large format printing for banners and posters*

Advertise your sale with a poster shoppers can read from across the street. Hosting an event? Welcome guests with a banner at the entrance.

📏 Send us the width, height and number of prints you need for a quote.`,
    status: `🎨 *Banners and posters for your sale or event*

Send us the width, height and number of prints for a quote.`,
  },
  {
    id: 'cctv-offer',
    product: 'cctv',
    kind: 'offer',
    text: `📹 *Check on your home or shop from your phone*

We install CCTV cameras with live viewing, night vision and motion alerts. See who’s at the gate or keep an eye on the till while you’re away.

🏠 Tell us which areas you’d like to cover for an installation quote.`,
    status: `📹 *Check on your home or shop from your phone*

We install CCTV with live viewing and night vision. Tell us which areas you’d like to cover for a quote.`,
  },
  {
    id: 'flyers-offer',
    product: 'flyers',
    kind: 'offer',
    text: `📣 *Bulk flyer printing for your next promotion*

Opening a shop, running a sale or hosting an event? Put the date, directions and your contact details in people’s hands.

🗓️ Send us your flyer size, quantity and deadline for a bulk printing quote.`,
    status: `📣 *Flyers for your next promotion*

Send us the size, quantity and deadline for a bulk printing quote.`,
  },
  {
    id: 'wifi-offer',
    product: 'wifi',
    kind: 'offer',
    text: `📶 *Wi-Fi extenders for your home or office*

Strong signal in the lounge but struggling to connect in the back room? A *wireless extender* can help your Wi-Fi reach further, even on Starlink.

📲 Tell us which router you use and where the signal drops. We’ll help you choose the right extender or other network equipment.`,
    status: `📶 *Weak Wi-Fi in the back room?*

Tell us which router you use and where the signal drops. We’ll help you choose the right extender.`,
  },

  // --- Tips -----------------------------------------------------------------
  {
    id: 'toner-tip-rock',
    product: 'toner',
    kind: 'tip',
    text: `🖨️ *Laser printer fading? Try this first*

Switch the printer off, take out the toner cartridge and rock it gently from side to side a few times. This spreads the powder that’s left and can get you a few more pages.

Still faint? Then it’s time for a new cartridge.`,
    status: `🖨️ *Laser printer fading?*

Take out the toner cartridge, rock it gently from side to side and print again. It can get you a few more pages.`,
  },
  {
    id: 'toner-tip-code',
    product: 'toner',
    kind: 'tip',
    text: `🔎 *Order the right toner the first time*

Look for the short code on the label of your old cartridge, such as CF283A or TK-1170. Printers with similar names often take different toner, and the code tells you exactly which one you need.

No cartridge at hand? Use the full model number printed on the printer.`,
    status: `🔎 *Buying toner?*

Check the short code on your old cartridge first, such as CF283A or TK-1170. It tells you exactly which toner you need.`,
  },
  {
    id: 'toner-tip-storage',
    product: 'toner',
    kind: 'tip',
    text: `📦 *Keep your spare toner sealed*

Leave a spare cartridge in its packaging until the day you need it. Store it somewhere cool and dry, away from sunlight.

Light and heat can damage a cartridge before it prints a single page.`,
    status: `📦 *Bought a spare toner?*

Keep it sealed, cool and out of the sun until you need it. Light and heat can damage it.`,
  },
  {
    id: 'cctv-tip-position',
    product: 'cctv',
    kind: 'tip',
    text: `📹 *Where should your first camera go?*

Start with the places everyone must pass: the entrance, the gate and the till.

Mount the camera about 2.5 to 3 metres up. That’s hard to reach but still low enough to see a face. Point it away from direct sun, which washes out the picture.`,
    status: `📹 *Where should your first camera go?*

Start with the entrance, the gate and the till. Mount it 2.5 to 3 metres up, facing away from direct sun.`,
  },
  {
    id: 'cctv-tip-power',
    product: 'cctv',
    kind: 'tip',
    text: `🔋 *Will your cameras record during a power cut?*

The cameras and the recorder need power, and so does the router if you watch from your phone. A small UPS or battery backup can keep all three running when the electricity goes.

Test it: switch off the mains and check that you can still see the live view.`,
    status: `🔋 *Will your cameras record during a power cut?*

Switch off the mains and check. The cameras, recorder and router all need backup power.`,
  },
  {
    id: 'cctv-tip-check',
    product: 'cctv',
    kind: 'tip',
    text: `🔐 *A five-minute CCTV check*

1. Play back something from yesterday to confirm it’s recording.
2. Check that the date and time are right.
3. Wipe the lens with a soft, dry cloth.
4. Change the password if it’s still the one it came with.

Do it once a month, so you don’t find the problem on the day you need the footage.`,
    status: `🔐 *Monthly CCTV check*

Play back yesterday’s recording, check the date and time, and wipe the lens. Still using the password it came with? Change it today.`,
  },
  {
    id: 'wifi-tip-extender',
    product: 'wifi',
    kind: 'tip',
    text: `📶 *Where to put a Wi-Fi extender*

Most people put it in the room with no signal. Place it about halfway between the router and that room, where the Wi-Fi is still good.

An extender repeats the signal it receives. Give it a weak signal and it passes on a weak signal.`,
    status: `📶 *Got a Wi-Fi extender?*

Place it halfway between the router and the weak spot, where the signal is still good.`,
  },
  {
    id: 'wifi-tip-router',
    product: 'wifi',
    kind: 'tip',
    text: `📡 *Move your router before you spend money*

Put it out in the open, up high and near the middle of the building. Keep it away from thick walls, metal cabinets and the microwave, which all weaken the signal.

Then check the back room again. If it’s still weak, an extender can help.`,
    status: `📡 *Weak Wi-Fi? Move the router first*

Put it up high, in the open and near the middle of the building, away from metal cabinets and the microwave.`,
  },
  {
    id: 'wifi-tip-bands',
    product: 'wifi',
    kind: 'tip',
    text: `📱 *Which Wi-Fi network should you pick: 2.4 GHz or 5 GHz?*

Many routers show both.

*5 GHz* is faster when you’re close to the router. Use it for video in the same room.
*2.4 GHz* reaches further and gets through walls better. Use it at the far end of the house.`,
    status: `📱 *2.4 GHz or 5 GHz Wi-Fi?*

Near the router, pick 5 GHz for speed. Far away or behind walls, pick 2.4 GHz.`,
  },
  {
    id: 'banners-tip-letters',
    product: 'banners',
    kind: 'tip',
    text: `📏 *How big should the letters on a banner be?*

As a rule of thumb, allow 2.5 cm of letter height for every 3 metres of distance. To be read from 30 metres away, letters should be about 25 cm tall.

Fewer words means bigger letters. Stick to what, when and where.`,
    status: `📏 *Planning a banner?*

To be read from 30 metres away, letters should be about 25 cm tall. Fewer words means bigger letters.`,
  },
  {
    id: 'banners-tip-artwork',
    product: 'banners',
    kind: 'tip',
    text: `🎨 *Sending a logo or design for printing?*

WhatsApp shrinks photos, and a shrunken logo looks blurry on a big banner. Send the file as a *document* instead: tap attach, choose Document and pick the file.

PDF is best. If you only have a picture, send the largest version you have.`,
    status: `🎨 *Sending artwork for printing?*

Send it on WhatsApp as a *document*, not a photo. Photos get shrunk and print blurry.`,
  },
  {
    id: 'flyers-tip-checklist',
    product: 'flyers',
    kind: 'tip',
    text: `📝 *Five things to put on every flyer*

1. One clear headline
2. What you’re offering
3. The date and time
4. Directions
5. Your phone number

Before you print, ask someone else to read it and dial the number.`,
    status: `📝 *Before you print a flyer*

Ask someone else to read it, check the date and dial the phone number.`,
  },
  {
    id: 'flyers-tip-size',
    product: 'flyers',
    kind: 'tip',
    text: `✂️ *A5 or A4 for your flyers?*

A5 is half an A4 page, so you get two flyers from each sheet. It suits one offer or one event.

Choose A4 when people need the detail, such as a menu or a price list.`,
    status: `✂️ *A5 or A4 flyers?*

A5 suits one offer or event, and you get two from each A4 sheet. Choose A4 for a menu or price list.`,
  },

  // --- Follow ---------------------------------------------------------------
  // {{botNumber}} is the number that posts the Status, which is the one people
  // have to save. The channel line is added only once a channel is set up.
  {
    id: 'follow-status',
    product: null,
    kind: 'follow',
    text: `📲 *Get our offers and tech tips on WhatsApp Status*

Save *{{botNumber}}* as “Venta Tech” and send us a quick hello, so we can save your number too. Our updates will then show in your Status tab each day.`,
  },
  {
    id: 'follow-channel',
    product: null,
    kind: 'follow',
    status: `📢 *Follow the Venta Tech channel*

Tips on printers, Wi-Fi and CCTV, three times a week.`,
  },
];

module.exports = { PRODUCTS, posts };
