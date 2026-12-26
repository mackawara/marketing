const axios = require('axios');
const config = require('../config');

const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';

// Pictures and videos in the shared folder. Reloaded at every startup, which
// the nightly recycle makes at least once a day.
let cachedFiles = [];

const listFolder = async (folderId) => {
    const response = await axios.get(DRIVE_FILES_URL, {
        params: {
            q: `'${folderId}' in parents and trashed = false`,
            key: config.GOOGLE_API_KEY,
            fields: 'files(id, name, mimeType)',
            pageSize: 1000,
        },
    });
    return response.data.files || [];
};

const isMedia = (file) => /^(image|video)\//.test(file.mimeType);

// `path` includes the subfolder name, so a picture can be matched to a product
// by either: "toner-hp.jpg", or any name inside a folder called "Toner".
const toMedia = (file, folderName) => ({
    id: file.id,
    filename: file.name,
    path: folderName ? `${folderName}/${file.name}` : file.name,
    // Contains the API key: never log it.
    url: `${DRIVE_FILES_URL}/${file.id}?alt=media&key=${config.GOOGLE_API_KEY}`,
});

const initDriveCache = async () => {
    try {
        const entries = await listFolder(config.GOOGLE_DRIVE_FOLDER_ID);
        const files = entries.filter(isMedia).map((file) => toMedia(file));

        for (const folder of entries.filter((entry) => entry.mimeType === FOLDER_MIME_TYPE)) {
            const children = await listFolder(folder.id);
            files.push(...children.filter(isMedia).map((file) => toMedia(file, folder.name)));
        }

        cachedFiles = files;
        console.log(`[drive] Cached ${cachedFiles.length} pictures and videos.`);
    } catch (error) {
        console.error('[drive] Could not list the Google Drive folder:', error.response?.status || '', error.message);
        cachedFiles = [];
    }
};

// Tries again if startup could not reach Drive; otherwise one failed request at
// 03:00 would mean a whole day without pictures.
const getMediaFiles = async () => {
    if (cachedFiles.length === 0) await initDriveCache();
    return cachedFiles;
};

module.exports = { initDriveCache, getMediaFiles };
