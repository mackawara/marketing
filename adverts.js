const advertContact = require('./config/advertContact');

const advertMessages = [
  `🖨️ *Which toner cartridge fits your printer?*

📸 Send us your printer model or a photo of the label on your old cartridge. We’ll match it to the right toner and send you the price.

We supply cartridges for HP, Canon, Kyocera, Ricoh, Xerox and more.`,

  `🎨 *Large format printing for banners and posters*

Advertise your sale with a poster shoppers can read from across the street. Hosting an event? Welcome guests with a banner at the entrance.

📏 Send us the width, height and number of prints you need for a quote.`,

  `📹 *Check on your home or shop from your phone*

We install CCTV cameras with live viewing, night vision and motion alerts. See who’s at the gate or keep an eye on the till while you’re away.

🏠 Tell us which areas you’d like to cover for an installation quote.`,

  `📣 *Bulk flyer printing for your next promotion*

Opening a shop, running a sale or hosting an event? Put the date, directions and your contact details in people’s hands.

🗓️ Send us your flyer size, quantity and deadline for a bulk printing quote.`,

  `📶 *Wi-Fi extenders for your home or office*

Strong signal in the lounge but struggling to connect in the back room? A *wireless extender* can help your Wi-Fi reach further, even on Starlink.

📲 Tell us which router you use and where the signal drops. We’ll help you choose the right extender or other network equipment.`,
];

module.exports = advertMessages.map(message => `${message}\n\n${advertContact}`);
