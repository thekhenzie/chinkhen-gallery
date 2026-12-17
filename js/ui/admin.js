// Admin page: Google sign-in (allowlisted), album status, totals, hide/unhide, downloads.
import { posts, watchAuth, signInAdmin, finishAdminRedirect, signOut, isAdminUser, previewUrl, watchSite, setSiteMode } from '../firebase.js';
import { siteMode } from '../window.js';
import { DRIVE_FOLDER_ID } from '../config.js';
import { displayName, timeAgo } from '../format.js';
import { h, $, toast } from './dom.js';

const show = (id, on) => { $(id).hidden = !on; };
$('#drive-link').href = `https://drive.google.com/drive/folders/${DRIVE_FOLDER_ID}`;

let feed = null;
let posting = false;
let lastList = [];

$('#sign-in').addEventListener('click', async () => {
  $('#auth-msg').textContent = '';
  try { await signInAdmin(); } catch (e) { $('#auth-msg').textContent = `Sign-in didn't finish: ${e.code || e.message}`; }
});
$('#sign-out').addEventListener('click', () => signOut());
$('#switch-account').addEventListener('click', async () => { await signOut(); signInAdmin().catch(() => {}); });
finishAdminRedirect().catch((e) => { $('#auth-msg').textContent = `Sign-in didn't finish: ${e.code || e.message}`; });

watchAuth((user) => {
  const signedIn = !!user && !user.isAnonymous;
  const admin = isAdminUser(user);
  show('#signed-out', !signedIn);
  show('#sign-out', signedIn);
  show('#admin-ui', admin);
  show('#not-admin', signedIn && !admin);
  $('#who').textContent = signedIn ? user.email : '';
  $('#not-admin-email').textContent = user?.email || '';
  if (admin && !feed) start();
  if (!admin && feed) { feed.unsubscribe(); feed = null; }
});

let totalsSeq = 0;
async function refreshTotals(list) {
  $('#t-posts').textContent = String(list.length);
  const mine = ++totalsSeq; // only the newest count wins
  try {
    const c = await posts.getCounts({ admin: true });
    if (mine !== totalsSeq) return;
    $('#t-photos').textContent = String(c.photos);
    $('#t-videos').textContent = String(c.videos);
    $('#t-hidden').textContent = String(c.hidden);
  } catch { /* offline */ }
}

async function toggle(kind, id, hidden) {
  if (posting) return;
  posting = true;
  try {
    await posts.setHidden(kind, id, hidden);
    toast(hidden ? 'Hidden from guests.' : 'Visible to guests again.');
    refreshTotals(lastList); // the live update fires before the server has the change
  } catch (e) {
    toast(`Couldn't change that: ${e.code || e.message}`);
  } finally { posting = false; }
}

function renderPost(p) {
  const when = p.createdAt?.toDate?.();
  return h('article', { class: `a-post${p.hidden ? ' is-hidden' : ''}` },
    h('div', { class: 'a-post-head' },
      h('div', { class: 'meta' },
        h('span', { class: 'post-name' }, displayName(p.guestName), ' ', p.hidden ? h('span', { class: 'tag' }, 'Hidden') : null),
        h('span', { class: 'post-time' }, when ? `${timeAgo(when)} · ${when.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}` : '')),
      h('button', { class: 'btn-plain', type: 'button', onclick: () => toggle('post', p.id, !p.hidden) }, p.hidden ? 'Unhide post' : 'Hide post')),
    p.caption ? h('p', { class: 'post-caption' }, p.caption) : null,
    h('div', { class: 'a-items' }, p.items.map((it) => {
      const src = previewUrl(it.kind === 'video' ? it.posterPath : it.thumbPath);
      return h('div', { class: `a-item${it.hidden ? ' is-hidden' : ''}` },
        src ? h('img', { src, alt: '', loading: 'lazy' }) : null,
        it.hidden ? h('span', { class: 'tag' }, 'Hidden') : null,
        h('button', { class: 'toggle', type: 'button', onclick: () => toggle('item', it.id, !it.hidden) }, it.hidden ? 'Unhide' : (it.kind === 'video' ? 'Hide video' : 'Hide')));
    })));
}

function start() {
  const root = $('#admin-feed');
  feed = posts.watchFeed((list) => {
    lastList = list;
    root.replaceChildren(...(list.length ? list.map(renderPost) : [h('p', { class: 'list-hint' }, 'No posts yet.')]));
    refreshTotals(list);
  }, { admin: true, pageSize: 40, onError: (e) => toast(`Couldn't load posts: ${e.code || e.message}`) });
  new IntersectionObserver((e) => { if (e[0].isIntersecting && feed?.hasMore()) feed.loadMore(); }, { rootMargin: '600px 0px' }).observe($('#sentinel'));
}

const STATUS_TEXT = {
  open: 'Right now: open. Guests can see the album and share photos.',
  auto: 'Right now: following the wedding dates.',
  hidden: 'Right now: hidden. Guests see only the cover.',
};
let currentMode = null;
watchSite((settings) => {
  currentMode = siteMode(settings);
  $('#status-now').textContent = STATUS_TEXT[currentMode];
  for (const r of document.querySelectorAll('input[name="mode"]')) r.checked = r.value === currentMode;
});
for (const r of document.querySelectorAll('input[name="mode"]')) {
  r.addEventListener('change', async () => {
    const box = $('.choices');
    box.classList.add('saving');
    try {
      await setSiteMode(r.value);
      toast({ open: 'The album is open.', auto: 'The album follows the wedding dates.', hidden: 'The album is hidden from guests.' }[r.value]);
    } catch (e) {
      toast(`Couldn't change the status: ${e.code || e.message}`);
      for (const x of document.querySelectorAll('input[name="mode"]')) x.checked = x.value === currentMode;
    } finally { box.classList.remove('saving'); }
  });
}
