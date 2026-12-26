// Turns an entry from adverts.js into the message that is sent: wording, chat
// link, address, and a picture of the same product.
const { client, MessageMedia } = require('../../config/wwebjsConfig');
const { PRODUCTS, posts } = require('../../adverts');
const advertContact = require('../../config/advertContact');
const { SHOP_NUMBER } = require('../../config/marketing');
const drive = require('../googleDrive');
const store = require('./store');

const SURFACE_LETTER = { group: 'G', status: 'S', channel: 'C' };
const FOLLOW_CODE = 'STATUS'; // tapped from "save our number"
const GENERAL_CODE = 'INFO'; // tapped from a poster we can't match to a product
const MAX_DOWNLOAD_ATTEMPTS = 3;
const SHORT_ADDRESS = '📍 Venta Tech, Shop 1, TM Pick n Pay Mall, Hwange';

// "TONER-G" in the first message a customer sends says what they want and where
// they saw it, to the person replying and to the weekly report.
const chatLink = (number, code, surface) => `https://wa.me/${number}?text=${code}-${SURFACE_LETTER[surface]}`;

const ENQUIRY = new RegExp(
  `^\\s*(${[...Object.values(PRODUCTS).map((p) => p.code), FOLLOW_CODE, GENERAL_CODE].join('|')})-([GSC])\\b`,
  'i',
);

const parseEnquiry = (body) => {
  const match = ENQUIRY.exec(body || '');
  if (!match) return null;
  const surface = Object.keys(SURFACE_LETTER).find((key) => SURFACE_LETTER[key] === match[2].toUpperCase());
  return { code: match[1].toUpperCase(), surface };
};

// --- Pictures ---------------------------------------------------------------

const normalise = (text) => ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;

// The product a Drive file belongs to, or null.
const productOf = (file) => {
  const path = normalise(file.path);
  const match = Object.entries(PRODUCTS).find(([, product]) =>
    product.media.some((word) => path.includes(` ${word} `) || path.includes(` ${word}s `)),
  );
  return match ? match[0] : null;
};

const download = async (file) => {
  try {
    const media = await MessageMedia.fromUrl(file.url, { filename: file.filename, unsafeMime: true });
    // Drive answers an error with JSON or HTML, which would otherwise be sent
    // to a group as a broken file.
    if (!/^(image|video)\//.test(media.mimetype || '') || !media.data) {
      throw new Error(`got ${media.mimetype || 'no content type'} instead of a picture`);
    }
    return media;
  } catch (err) {
    console.error(`[compose] Could not download "${file.path}" from Drive:`, err.message);
    return null;
  }
};

// Downloads the file this surface has gone longest without. If it won't
// download, tries the next: a broken file is never marked as used, so it would
// otherwise stay first in line for good.
const nextPicture = async (files, surface) => {
  if (files.length === 0) return null;
  const lastUsed = await store.getMediaLastUsed(surface);
  const oldestFirst = [...files].sort((a, b) => Number(lastUsed.get(a.id) || 0) - Number(lastUsed.get(b.id) || 0));

  for (const file of oldestFirst.slice(0, MAX_DOWNLOAD_ATTEMPTS)) {
    const media = await download(file);
    if (media) return { file, media };
  }
  return null;
};

// A picture that shows something else is worse than none, so there is
// deliberately no fallback to a random file.
const pictureFor = async (product, surface) => {
  if (!product) return {};
  const files = (await drive.getMediaFiles()).filter((file) => productOf(file) === product);
  const picture = await nextPicture(files, surface);
  return picture ? { media: picture.media, mediaId: picture.file.id } : {};
};

// --- Messages ---------------------------------------------------------------

const botNumber = () => client.info?.wid?.user || null;
const localNumber = (number) => number.replace(/^263/, '0');

const wordingFor = (post, surface) => (surface === 'status' ? post.status : post.text);

// The posts that can go out on this surface right now.
const availablePosts = (surface, channelLink) =>
  posts.filter((post) => {
    if (!wordingFor(post, surface)) return false;
    if (post.id === 'follow-status') return Boolean(botNumber());
    if (post.id === 'follow-channel') return Boolean(channelLink);
    return true;
  });

const callToAction = (post, surface, channelLink) => {
  if (post.id === 'follow-channel') return `👉 ${channelLink}`;
  if (post.id === 'follow-status') {
    const lines = [`👉 Say hello: ${chatLink(botNumber(), FOLLOW_CODE, surface)}`];
    if (channelLink) lines.push(`📢 Or follow our channel: ${channelLink}`);
    return lines.join('\n');
  }
  const label = post.kind === 'offer' ? 'Get a quote' : 'Need a hand? Ask us';
  return `👉 ${label}: ${chatLink(SHOP_NUMBER, PRODUCTS[post.product].code, surface)}`;
};

const composeText = (post, surface, channelLink) => {
  const parts = [wordingFor(post, surface), callToAction(post, surface, channelLink)];
  // Only a group offer needs the full directions. On a tip they would turn
  // useful advice back into an advert.
  if (post.kind === 'offer') parts.push(surface === 'group' ? advertContact : SHORT_ADDRESS);
  return parts.join('\n\n').replace(/{{botNumber}}/g, () => localNumber(botNumber()));
};

const compose = async (post, surface, channelLink) => ({
  postId: post.id,
  kind: post.kind,
  product: post.product,
  text: composeText(post, surface, channelLink),
  ...(await pictureFor(post.product, surface)),
});

// A designed poster from Drive with a short caption. Status only. Returns null
// when there is no picture to post.
const composePoster = async (surface) => {
  const picture = await nextPicture(await drive.getMediaFiles(), surface);
  if (!picture) return null;

  const { file, media } = picture;
  const product = productOf(file);
  const lead = product ? `*${PRODUCTS[product].label}*\n\n` : '';
  const link = chatLink(SHOP_NUMBER, product ? PRODUCTS[product].code : GENERAL_CODE, surface);
  return {
    postId: 'poster',
    kind: 'poster',
    product,
    text: `${lead}👉 Ask us about this: ${link}\n\n${SHORT_ADDRESS}`,
    media,
    mediaId: file.id,
  };
};

module.exports = { availablePosts, compose, composePoster, composeText, parseEnquiry, productOf, botNumber };
