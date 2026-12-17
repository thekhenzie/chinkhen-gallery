// Guest page entry: sign in quietly, show the cover and feed, run shares.
import { posts, likes, ensureGuestUser, isAdminUser, watchAuth, uploadPreview, previewUrl, watchSite, auth, DEV } from '../firebase.js';
import { isUploadOpen } from '../window.js';
import { makeImagePreviews, makeVideoPoster } from '../previews.js';
import { uploadOriginal as driveUpload } from '../original-upload.js';
import { createPostUploader } from '../upload-flow.js';
import { createShareSheet } from './share-sheet.js';
import { createUploadScreen } from './upload-screen.js';
import { createFeed } from './feed.js';
import { createViewer } from './viewer.js';
import { $, describeFiles, toast, thanksToast } from './dom.js';
import { createMyPosts } from '../mine.js';

const shareBtn = $('#share-btn'); // in the cover
const shareBar = $('#share-bar'); // floating copy once the cover's button is off screen
let coverBtnVisible = true;
new IntersectionObserver((e) => { coverBtnVisible = e[0].isIntersecting; refreshWindow(); }).observe($('.upload-area'));
const shareNote = $('#share-note');
const countEl = $('#count');

let site = { until: null, hidden: false };
let user = null;
let uploading = false;

// Local test mode stands in for Drive so screens can be tried without real uploads.
const uploadOriginal = DEV ? (await import('../dev-upload.js')).fakeUploadOriginal : driveUpload;

function refreshWindow() {
  const state = isUploadOpen(new Date(), { isAdmin: isAdminUser(user), rehearsalUntil: site.until, hidden: site.hidden });
  shareBtn.hidden = state !== 'open';
  shareBar.hidden = state !== 'open' || coverBtnVisible;
  shareNote.hidden = state === 'open' || state === 'hidden';
  $('#feed').hidden = state === 'hidden';
  if (state === 'hidden') countEl.textContent = 'This album is private for now.';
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
    if (refreshWindow() === 'hidden') return;
    try {
      const { photos, videos } = await posts.getCounts();
      countEl.textContent = photos + videos
        ? `${describeFiles(photos, videos)} collected`
        : (refreshWindow() === 'before' ? 'Album opens on the wedding day' : 'Be the first to share a photo');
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
  uploading = true;
  await ensureGuestUser();
  const ctl = uploader.start({ files, guestName, caption });
  const res = await screen.show(ctl, { files, thumbs });
  uploading = false;
  if (res.posted) {
    mine.remember({ id: res.postId, photos: res.photos, videos: res.videos });
    showMine();
    sheet.reset();
    lastCountAt = 0; refreshCounts(); // count again once the server has the post
    // Back on the album, with their new post at the top and a thank-you card.
    $('.upload-area').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const n = res.photos + res.videos;
    thanksToast('Thank you for sharing!', `Your ${describeFiles(res.photos, res.videos)} ${n === 1 ? 'is' : 'are'} in the album for everyone to enjoy.`);
  }
  else toast('Nothing was posted. Your photos are still selected, so you can try again.');
}

// Posts this phone shared: "(You)" beside the name, and a thank-you line under the upload card.
const mine = createMyPosts();
const isMine = (post) => mine.isMine(post, auth.currentUser?.uid);
function showMine() {
  const t = mine.totals();
  const note = $('#mine-note');
  note.hidden = !(t.photos + t.videos);
  note.textContent = `You've shared ${describeFiles(t.photos, t.videos)}. Thank you!`;
  $('.upload-card strong').textContent = t.photos + t.videos ? 'Add more photos' : 'Upload your photos';
}
showMine();

const feed = createFeed({
  posts, likes, previewUrl, isMine,
  openViewer: (post, i) => viewer.open(post, i),
  onChange: () => { refreshCounts(); viewer?.refresh(); },
});
const viewer = createViewer({ likes, previewUrl, isMine, isLiked: (id) => feed.isLiked(id), getPost: (id) => feed.getPost(id) });

for (const b of document.querySelectorAll('[data-share]')) b.addEventListener('click', () => {
  if (refreshWindow() !== 'open') return;
  sheet.pick();
});

watchAuth((u) => { user = u; refreshWindow(); });
// Album status from the admin page. If it flips between hidden and shown while a guest has the
// page open, reload so the feed starts or stops cleanly (never in the middle of an upload).
let siteKnown;
const siteReady = new Promise((resolve) => { siteKnown = resolve; });
let firstSite = true;
watchSite((s) => {
  const flipped = !firstSite && s.hidden !== site.hidden;
  site = s; firstSite = false; siteKnown();
  if (flipped && !uploading && !isAdminUser(user)) { location.reload(); return; }
  refreshWindow(); refreshCounts();
});
setInterval(refreshWindow, 60_000);

try {
  await ensureGuestUser();
  await siteReady;
  if (refreshWindow() !== 'hidden') feed.start();
  refreshCounts();
} catch (err) {
  console.error(err);
  countEl.textContent = 'The album could not load. Check your connection and refresh the page.';
}
