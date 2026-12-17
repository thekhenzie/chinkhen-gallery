// Full-screen viewer: swipe through a post, double-tap to like, play videos from Drive.
import { displayName, timeAgo, fullTime } from '../format.js';
import { h, $, heartIcon } from './dom.js';

const PROCESSING_MS = 10 * 60 * 1000;

export function createViewer({ likes, previewUrl, isLiked, getPost, isMine = () => false }) {
  const dialog = $('#viewer');
  const track = $('#viewer-track');
  const credit = $('#viewer-credit');
  const heart = $('#viewer-heart');
  let post = null;
  let index = 0;
  let pushed = false;

  heart.replaceChildren(heartIcon());

  function slide(item) {
    const s = h('div', { class: 'slide' });
    if (item.kind === 'video') {
      const poster = previewUrl(item.posterPath);
      const btn = h('button', { class: 'poster-btn', type: 'button', 'aria-label': 'Play video' },
        poster ? h('img', { 'data-src': poster, alt: '' }) : h('div', { style: { width: '70vw', aspectRatio: '16/9', background: '#1c2a3a' } }),
        h('span', { class: 'play', 'aria-hidden': 'true' }, h('svg', {})));
      btn.querySelector('.play').innerHTML = '<svg viewBox="0 0 72 72" width="72" height="72"><circle cx="36" cy="36" r="35" fill="rgba(248,246,241,.9)"/><path d="M30 24l20 12-20 12z" fill="#2f4359"/></svg>';
      btn.addEventListener('click', () => {
        btn.replaceWith(h('iframe', { src: `https://drive.google.com/file/d/${encodeURIComponent(item.driveFileId)}/preview`, allow: 'autoplay; fullscreen', allowFullscreen: true, title: 'Video' }));
      });
      s.append(btn);
      const created = item.createdAt?.toDate?.();
      if (created && Date.now() - created.getTime() < PROCESSING_MS) s.append(h('p', { class: 'processing' }, 'Video is still processing. Check back in a few minutes.'));
    } else {
      const src = previewUrl(item.displayPath || item.thumbPath);
      s.append(src ? h('img', { 'data-src': src, alt: `Photo shared by ${displayName(post.guestName)}` }) : h('p', { class: 'processing' }, 'Preview not available. Open the original below.'));
    }
    return s;
  }

  function load(i) {
    for (const j of [i - 1, i, i + 1]) {
      const img = track.children[j]?.querySelector('img[data-src]');
      if (img) { img.src = img.dataset.src; img.removeAttribute('data-src'); }
    }
  }

  function updateChrome() {
    const item = post.items[index];
    const n = post.items.length;
    const who = displayName(post.guestName);
    const when = post.createdAt?.toDate?.();
    credit.replaceChildren(`Shared by ${who === 'A guest' ? 'a guest' : who}${isMine(post) ? ' (You)' : ''}`,
      when ? h('span', { title: fullTime(when) }, ` · ${timeAgo(when)}`) : null,
      n > 1 ? ` · ${index + 1} of ${n}` : '',
      item.driveFileId ? h('br') : null,
      // Built from the Drive id, never from a stored URL.
      item.driveFileId ? h('a', { href: `https://drive.google.com/file/d/${encodeURIComponent(item.driveFileId)}/view`, target: '_blank', rel: 'noopener' }, 'Open original') : null);
    const fresh = getPost(post.id)?.items.find((i) => i.id === item.id) || item;
    const on = isLiked(item.id);
    heart.setAttribute('aria-pressed', String(on));
    heart.setAttribute('aria-label', on ? 'Unlike' : 'Like');
    heart.replaceChildren(heartIcon(), fresh.likeCount ? String(fresh.likeCount) : '');
    $('#viewer-prev').hidden = index === 0;
    $('#viewer-next').hidden = index === n - 1;
    load(index);
  }

  function goTo(i, smooth = true) {
    index = Math.max(0, Math.min(post.items.length - 1, i));
    track.scrollTo({ left: index * track.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
    updateChrome();
  }

  async function like({ onlyAdd = false } = {}) {
    const item = post.items[index];
    if (onlyAdd && isLiked(item.id)) { burst(); return; }
    if (!isLiked(item.id)) burst();
    try { await likes.toggleLike(item.id); } catch { /* offline */ }
  }

  function burst() {
    const b = h('div', { class: 'burst', 'aria-hidden': 'true' });
    b.innerHTML = '<svg viewBox="0 0 24 24" width="110" height="110"><path d="M12 20.5C5.5 15.8 3 12.6 3 9.3 3 6.6 5.1 4.6 7.6 4.6c1.7 0 3.2.9 4.4 2.5 1.2-1.6 2.7-2.5 4.4-2.5C18.9 4.6 21 6.6 21 9.3c0 3.3-2.5 6.5-9 11.2z"/></svg>';
    dialog.append(b);
    setTimeout(() => b.remove(), 750);
  }

  let scrollTimer;
  track.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      const i = Math.round(track.scrollLeft / track.clientWidth);
      if (i !== index) { index = i; updateChrome(); }
    }, 80);
  }, { passive: true });

  // Double-tap to like (photos only; taps on a video start it).
  let lastTap = 0;
  track.addEventListener('pointerup', (e) => {
    if (post?.items[index]?.kind === 'video' || e.pointerType === 'mouse' && e.detail < 2) { if (e.detail === 2) like({ onlyAdd: true }); return; }
    const now = Date.now();
    if (now - lastTap < 320) { like({ onlyAdd: true }); lastTap = 0; } else lastTap = now;
  });

  // Swipe down to close.
  let startY = null;
  track.addEventListener('touchstart', (e) => { startY = e.touches.length === 1 ? e.touches[0].clientY : null; }, { passive: true });
  track.addEventListener('touchend', (e) => {
    if (startY != null && e.changedTouches[0].clientY - startY > 110) close();
    startY = null;
  });

  heart.addEventListener('click', () => like());
  $('#viewer-close').addEventListener('click', () => close());
  $('#viewer-prev').addEventListener('click', () => goTo(index - 1));
  $('#viewer-next').addEventListener('click', () => goTo(index + 1));
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') goTo(index - 1);
    if (e.key === 'ArrowRight') goTo(index + 1);
  });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); // Esc
  addEventListener('popstate', () => { if (dialog.open) { pushed = false; close(); } });

  function open(p, i) {
    post = p;
    track.replaceChildren(...p.items.map(slide));
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    history.pushState({ viewer: true }, '');
    pushed = true;
    requestAnimationFrame(() => goTo(i, false));
  }

  function close() {
    if (!dialog.open) return;
    dialog.close();
    track.replaceChildren(); // stops any playing video
    document.body.style.overflow = '';
    if (pushed) { pushed = false; history.back(); }
  }

  return { open, refresh: () => { if (dialog.open && post) { post = getPost(post.id) || post; updateChrome(); } } };
}
