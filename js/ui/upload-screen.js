// The upload screen (polaroids + progress + retry/skip) and the thank-you screen.
import { h, $, describeFiles } from './dom.js';

const FAN = [{ r: -8, x: '-26px', y: '4px' }, { r: 6, x: '24px', y: '-2px' }, { r: -1, x: '0px', y: '0px' }];

export function createUploadScreen() {
  const overlay = $('#uploading');
  const stack = $('#stack');
  const bar = $('#up-bar');
  const title = $('#up-title');
  const detail = $('#up-detail');
  const keepOpen = $('#keep-open');
  const failedList = $('#failed-list');
  const partialBtn = $('#post-partial');
  const thanks = $('#thanks');
  let wakeLock = null;
  let busy = false;
  let names = new Map();

  const warnBeforeLeaving = (e) => { if (busy) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', warnBeforeLeaving);
  const holdScreen = async () => { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not supported */ } };
  document.addEventListener('visibilitychange', () => { if (busy && document.visibilityState === 'visible') holdScreen(); });

  function show(ctl, { files, thumbs }) {
    busy = true;
    names = new Map();
    overlay.hidden = false;
    thanks.hidden = true;
    document.body.style.overflow = 'hidden';
    holdScreen();
    stack.replaceChildren(...thumbs.map((src, i) => h('div', { class: 'polaroid landing', style: { '--r': `${FAN[i].r}deg`, '--x': FAN[i].x, '--y': FAN[i].y, animationDelay: `${i * 220}ms` } },
      h('div', { class: 'ph', style: src ? { backgroundImage: `url("${src}")` } : {} }))));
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
      wakeLock?.release?.(); wakeLock = null;
      overlay.hidden = true;
      if (res.posted) {
        const photos = Math.min(photoCount, res.posted);
        $('#thanks-detail').textContent = `Your ${describeFiles(photos, res.posted - photos)} ${res.posted === 1 ? 'is' : 'are'} in the album for everyone to enjoy.`;
        thanks.hidden = false;
        $('#thanks-btn').focus();
      } else {
        document.body.style.overflow = '';
      }
      return res;
    });
  }

  $('#thanks-btn').addEventListener('click', () => {
    thanks.hidden = true;
    document.body.style.overflow = '';
    $('.pages').scrollIntoView({ behavior: 'smooth' });
  });

  return { show };
}
