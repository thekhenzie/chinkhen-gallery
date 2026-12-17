// The upload screen: a stack of polaroids of the guest's own photos that keeps shuffling,
// progress, and retry/skip for files that fail.
import { h, $ } from './dom.js';

const FAN = [{ r: -1, x: '0px', y: '0px' }, { r: 6, x: '24px', y: '-2px' }, { r: -8, x: '-26px', y: '4px' }];
const SHUFFLE_MS = 1600;

export function createUploadScreen() {
  const overlay = $('#uploading');
  const stack = $('#stack');
  const bar = $('#up-bar');
  const title = $('#up-title');
  const detail = $('#up-detail');
  const keepOpen = $('#keep-open');
  const failedList = $('#failed-list');
  const partialBtn = $('#post-partial');
  let wakeLock = null;
  let busy = false;
  let names = new Map();

  const warnBeforeLeaving = (e) => { if (busy) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', warnBeforeLeaving);
  const holdScreen = async () => { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not supported */ } };
  document.addEventListener('visibilitychange', () => { if (busy && document.visibilityState === 'visible') holdScreen(); });

  // Three polaroids fanned out. Every 1.6 s the top one is tossed aside and the next photo
  // slides in underneath, so guests watch their own pictures go by while they upload.
  let shuffleTimer = null;
  const polaroid = (src) => h('div', { class: 'polaroid' }, h('div', { class: 'ph', style: src ? { backgroundImage: `url("${src}")` } : {} }));
  function place() {
    const cards = [...stack.children].filter((el) => !el.classList.contains('toss'));
    cards.forEach((el, i) => {
      const f = FAN[(cards.length - 1 - i) % FAN.length]; // the last child is the top card
      el.style.setProperty('--r', `${f.r}deg`);
      el.style.setProperty('--x', f.x);
      el.style.setProperty('--y', f.y);
    });
  }
  function startShuffle(thumbs) {
    stopShuffle();
    const deck = thumbs.length ? thumbs : [null];
    let next = 0;
    const count = Math.min(3, deck.length);
    const first = Array.from({ length: count }, () => polaroid(deck[next++ % deck.length])).reverse();
    first.forEach((el, i) => { el.classList.add('landing'); el.style.animationDelay = `${(count - 1 - i) * 220}ms`; });
    stack.replaceChildren(...first);
    place();
    if (deck.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    shuffleTimer = setInterval(() => {
      const top = [...stack.children].filter((el) => !el.classList.contains('toss')).at(-1);
      if (!top) return;
      top.classList.remove('landing', 'tuck'); // a card that slid in must lose that animation, or it never flies off
      top.classList.add('toss');
      setTimeout(() => top.remove(), 650);
      const incoming = polaroid(deck[next++ % deck.length]);
      incoming.classList.add('tuck');
      stack.prepend(incoming);
      place();
    }, SHUFFLE_MS);
  }
  function stopShuffle() { clearInterval(shuffleTimer); shuffleTimer = null; }

  function show(ctl, { files, thumbs }) {
    busy = true;
    names = new Map();
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    holdScreen();
    startShuffle(thumbs);
    partialBtn.onclick = () => ctl.skipFailed();

    const state0 = ctl.state();
    state0.items.forEach((it, i) => names.set(it.id, files[i]?.name || `File ${i + 1}`));
    const total = files.length;
    const photoCount = files.filter((f) => !f.type.startsWith('video/')).length;

    ctl.onState((s) => {
      const pct = s.totalBytes ? Math.round((100 * s.sentBytes) / s.totalBytes) : 0;
      bar.firstElementChild.style.width = `${pct}%`;
      bar.setAttribute('aria-valuenow', String(pct));
      const done = s.items.filter((i) => i.status === 'done').length;
      const failed = s.items.filter((i) => i.status === 'failed');

      if (s.phase === 'posting') { title.textContent = 'Adding them to the album…'; detail.textContent = ''; }
      else if (s.phase === 'error') {
        title.textContent = 'Your photos are uploaded, but the album didn\'t save them';
        detail.textContent = 'Check your connection, then try again.';
        failedList.replaceChildren(h('li', {}, h('span', { class: 'name' }, 'Saving to the album'), h('button', { type: 'button', onclick: () => ctl.retryPost() }, 'Try again')));
        return;
      } else if (failed.length) {
        title.textContent = failed.length === 1 ? 'One file didn\'t upload' : `${failed.length} files didn't upload`;
        detail.textContent = 'Try again, or skip it and post the rest.';
      } else {
        title.textContent = 'Wrapping your photos with love…';
        detail.textContent = `${photoCount === total ? 'Photo' : photoCount === 0 ? 'Video' : 'File'} ${Math.min(done + 1, total)} of ${total}`;
      }
      keepOpen.hidden = s.phase === 'posted';
      failedList.replaceChildren(...failed.map((it) => h('li', {},
        h('span', { class: 'name' }, names.get(it.id)),
        h('button', { type: 'button', onclick: () => ctl.retry(it.id) }, 'Try again'),
        h('button', { type: 'button', onclick: () => ctl.skip(it.id) }, 'Skip'))));
      partialBtn.hidden = !(failed.length && done > 0);
    });

    return ctl.done.then((res) => {
      busy = false;
      stopShuffle();
      wakeLock?.release?.(); wakeLock = null;
      overlay.hidden = true;
      document.body.style.overflow = '';
      return res;
    });
  }

  return { show };
}
