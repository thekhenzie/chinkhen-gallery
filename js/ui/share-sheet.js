// The share sheet: name, message, file picking with inline checks.
import { validateFile, validatePost, withType } from '../validate.js';
import { LIMITS } from '../config.js';
import { makeVideoPoster } from '../previews.js';
import { h, $, describeFiles } from './dom.js';

const MESSAGES = {
  too_long: 'This video is longer than 3 minutes. Please trim it in your Photos app first.',
  too_large: 'This file is over 2 GB, too large to upload.',
  bad_type: 'Only photos and videos can be shared.',
  too_many: `You can share up to ${LIMITS.maxFiles} at a time. Remove a few, then share the rest in another post.`,
};
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const NAME_KEY = 'gallery-guest-name';

export function createShareSheet({ onSubmit }) {
  const dialog = $('#sheet');
  const input = $('#files');
  const list = $('#picked');
  const msg = $('#share-msg');
  const postBtn = $('#post-btn');
  const nameEl = $('#guest-name');
  const captionEl = $('#caption');
  const counter = $('#caption-count');
  /** @type {{file: File, id: string, url: string|null, video: any, check: {ok:boolean, reason?:string}}[]} */
  let picked = [];
  let pickerOpen = false;
  let seq = 0;

  nameEl.value = localStorage.getItem(NAME_KEY) || '';

  const updateCounter = () => {
    const left = LIMITS.maxCaption - captionEl.value.length;
    counter.textContent = left <= 40 ? `${left} left` : '';
  };
  captionEl.addEventListener('input', updateCounter);

  function render() {
    list.replaceChildren(...picked.map((p) => {
      const media = p.file.type.startsWith('video/')
        ? (p.video?.posterUrl ? h('img', { src: p.video.posterUrl, alt: '' }) : h('video', { src: p.url, muted: true, playsInline: true, preload: 'metadata' }))
        : h('img', { src: p.url, alt: '', onerror: (e) => e.target.replaceWith(h('span', { class: 'placeholder' }, 'Photo')) });
      const dur = p.video?.durationSec ? h('span', { class: 'dur' }, `${Math.floor(p.video.durationSec / 60)}:${String(Math.round(p.video.durationSec % 60)).padStart(2, '0')}`) : null;
      return h('li', { class: p.check.ok ? '' : 'bad' }, media, dur,
        h('button', { class: 'remove', type: 'button', 'aria-label': `Remove ${p.file.name}`, onclick: () => remove(p.id) }, '×'));
    }));

    const problems = picked.filter((p) => !p.check.ok);
    const postCheck = validatePost(picked);
    msg.textContent = problems.length ? MESSAGES[problems[0].check.reason] : (!postCheck.ok && postCheck.reason === 'too_many' ? MESSAGES.too_many : '');
    const ok = picked.length && !problems.length && postCheck.ok;
    postBtn.disabled = !ok;
    const photos = picked.filter((p) => !p.file.type.startsWith('video/')).length;
    postBtn.textContent = picked.length ? `Share ${describeFiles(photos, picked.length - photos)}` : 'Share';
    $('#picker-label').textContent = picked.length ? 'Add more' : 'Choose photos and videos';
  }

  function remove(id) {
    const p = picked.find((x) => x.id === id);
    if (p?.url) URL.revokeObjectURL(p.url);
    if (p?.video?.posterUrl) URL.revokeObjectURL(p.video.posterUrl);
    picked = picked.filter((x) => x.id !== id);
    render();
  }

  async function add(files) {
    for (const file of Array.from(files, withType)) {
      const entry = { file, id: 'p' + ++seq, url: URL.createObjectURL(file), video: null, check: validateFile({ type: file.type, size: file.size, durationSec: null }) };
      picked.push(entry);
      if (file.type.startsWith('video/') && entry.check.ok) {
        // Read the length now so a too-long video is flagged before uploading starts.
        makeVideoPoster(file).then((v) => {
          entry.video = { ...v, posterUrl: v.poster ? URL.createObjectURL(v.poster) : null };
          entry.check = validateFile({ type: file.type, size: file.size, durationSec: v.durationSec });
          render();
        });
      }
    }
    render();
  }

  input.addEventListener('click', () => { pickerOpen = true; msg.textContent = ''; });
  input.addEventListener('change', () => {
    pickerOpen = false;
    add([...input.files]);
    input.value = '';
  });
  input.addEventListener('cancel', () => {
    if (pickerOpen && IOS) {
      msg.textContent = 'Nothing was added. If you chose a long video, your phone may be too low on storage to prepare it. Try a shorter clip, or free up some space and try again.';
    }
    pickerOpen = false;
  });

  postBtn.addEventListener('click', () => {
    if (postBtn.disabled) return;
    postBtn.disabled = true; // no double taps
    localStorage.setItem(NAME_KEY, nameEl.value.trim());
    const files = picked.map((p) => p.file);
    const videoInfo = new Map(picked.filter((p) => p.video).map((p) => [p.file, p.video]));
    const thumbs = picked.slice(0, 3).map((p) => p.video?.posterUrl || (p.file.type.startsWith('image/') ? p.url : null));
    dialog.close();
    onSubmit({ files, guestName: nameEl.value.trim(), caption: captionEl.value.trim(), videoInfo, thumbs });
  });

  $('#sheet-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); }); // tap the dimmed area

  return {
    open() { render(); dialog.showModal(); },
    /** From the upload card: show the sheet and open the phone's photo picker in the same tap. */
    pick() { render(); if (!dialog.open) dialog.showModal(); input.click(); },
    reset() {
      picked.forEach((p) => { if (p.url) URL.revokeObjectURL(p.url); });
      picked = []; captionEl.value = ''; updateCounter(); render();
    },
  };
}
