// Guest page entry: sign in quietly, show the cover and feed, run shares.
import { posts, likes, ensureGuestUser, isAdminUser, watchAuth, uploadPreview, previewUrl, watchRehearsal, auth, DEV } from '../firebase.js';
import { isUploadOpen } from '../window.js';
import { makeImagePreviews, makeVideoPoster } from '../previews.js';
import { uploadOriginal as driveUpload } from '../original-upload.js';
import { createPostUploader } from '../upload-flow.js';
import { createShareSheet } from './share-sheet.js';
import { createUploadScreen } from './upload-screen.js';
import { createFeed } from './feed.js';
import { createViewer } from './viewer.js';
import { $, describeFiles, toast } from './dom.js';

const shareBtn = $('#share-btn');
const shareNote = $('#share-note');
const countEl = $('#count');

let rehearsalUntil = null;
let user = null;

// Local test mode stands in for Drive so screens can be tried without real uploads.
const uploadOriginal = DEV ? (await import('../dev-upload.js')).fakeUploadOriginal : driveUpload;

function refreshWindow() {
  const state = isUploadOpen(new Date(), { isAdmin: isAdminUser(user), rehearsalUntil });
  shareBtn.hidden = state !== 'open';
  shareNote.hidden = state === 'open';
  shareNote.textContent = state === 'before'
    ? 'You can share photos here on the wedding day.'
    : 'Thank you for sharing your memories with us.';
  return state;
}

let countTimer = null;
let lastCountAt = 0;
function refreshCounts() {
  const run = async () => {
    lastCountAt = Date.now();
    try {
      const { photos, videos } = await posts.getCounts();
      countEl.textContent = photos + videos
        ? `${describeFiles(photos, videos)} shared so far`
        : (refreshWindow() === 'before' ? 'Our album opens on the wedding day.' : 'Be the first to add a photo to the album.');
    } catch { /* offline: keep the last text */ }
  };
  clearTimeout(countTimer);
  countTimer = setTimeout(run, Math.max(0, 4000 - (Date.now() - lastCountAt)));
}

const sheet = createShareSheet({ onSubmit: startUpload });
const screen = createUploadScreen();
const uploader = createPostUploader({
  newPostId: () => posts.newPostId(),
  newItemId: () => posts.newPostId(), // same random id generator
  getUid: () => auth.currentUser.uid,
  makeImagePreviews,
  makeVideoPoster: (f) => currentVideoInfo.get(f) ? Promise.resolve(currentVideoInfo.get(f)) : makeVideoPoster(f),
  uploadPreview,
  uploadOriginal,
  createPost: (p) => posts.createPost(p),
});
let currentVideoInfo = new Map();

async function startUpload({ files, guestName, caption, videoInfo, thumbs }) {
  currentVideoInfo = videoInfo;
  await ensureGuestUser();
  const ctl = uploader.start({ files, guestName, caption });
  const res = await screen.show(ctl, { files, thumbs });
  if (res.posted) { sheet.reset(); lastCountAt = 0; refreshCounts(); } // count again once the server has the post
  else toast('Nothing was posted. Your photos are still selected, so you can try again.');
}

const feed = createFeed({
  posts, likes, previewUrl,
  openViewer: (post, i) => viewer.open(post, i),
  onChange: () => { refreshCounts(); viewer?.refresh(); },
});
const viewer = createViewer({ likes, previewUrl, isLiked: (id) => feed.isLiked(id), getPost: (id) => feed.getPost(id) });

shareBtn.addEventListener('click', () => {
  if (refreshWindow() !== 'open') return;
  sheet.open();
});

watchAuth((u) => { user = u; refreshWindow(); });
watchRehearsal((until) => { rehearsalUntil = until; refreshWindow(); refreshCounts(); });
setInterval(refreshWindow, 60_000);

try {
  await ensureGuestUser();
  refreshWindow();
  feed.start();
  refreshCounts();
} catch (err) {
  console.error(err);
  countEl.textContent = 'The album could not load. Check your connection and refresh the page.';
}
