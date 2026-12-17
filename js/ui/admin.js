// Admin page: Google sign-in (allowlisted), totals, hide/unhide, rehearsal switch, downloads.
import { posts, watchAuth, signInAdmin, finishAdminRedirect, signOut, isAdminUser, previewUrl, watchRehearsal, setRehearsal } from '../firebase.js';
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

watchRehearsal((until) => {
  const on = until && until > new Date();
  show('#rehearsal-off', on);
  $('#rehearsal-on').textContent = on ? 'Extend by 24 hours' : 'Open uploads for 24 hours';
  $('#rehearsal-text').textContent = on
    ? `Early uploads are open until ${until.toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}. Anyone with the link can upload until then.`
    : 'Guests can upload from February 26 to March 26, 2027. Turn this on to let guests test uploading before then.';
});
$('#rehearsal-on').addEventListener('click', () => setRehearsal(new Date(Date.now() + 24 * 3600e3)).catch((e) => toast(e.message)));
$('#rehearsal-off').addEventListener('click', () => setRehearsal(null).catch((e) => toast(e.message)));
