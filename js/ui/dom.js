// Tiny DOM helpers. User text always goes in as text nodes, never as HTML.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);

export function heartIcon() {
  return document.getElementById('heart-icon').content.firstElementChild.cloneNode(true);
}

let toastTimer;
export function toast(text, ms = 4000) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), ms);
}

export function plural(n, one, many = one + 's') { return `${n} ${n === 1 ? one : many}`; }

export function describeFiles(photos, videos) {
  const parts = [];
  if (photos) parts.push(plural(photos, 'photo'));
  if (videos) parts.push(plural(videos, 'video'));
  return parts.join(' and ');
}

const REDUCED = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Little gold hearts that drift up out of `el` (a like, a thank-you). */
export function floatHearts(el, n = 3) {
  if (REDUCED()) return;
  // Drawn in a layer above the page, so they finish even if `el` is redrawn meanwhile.
  const r = el.getBoundingClientRect();
  const layer = h('div', { class: 'heart-layer', 'aria-hidden': 'true', style: { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` } });
  document.body.append(layer);
  setTimeout(() => layer.remove(), 1500);
  for (let i = 0; i < n; i++) {
    const s = heartIcon();
    s.classList.add('float-heart');
    s.style.setProperty('--dx', `${(i - (n - 1) / 2) * 16 + (Math.random() * 8 - 4)}px`);
    s.style.setProperty('--rot', `${Math.random() * 40 - 20}deg`);
    s.style.animationDelay = `${i * 90}ms`;
    layer.append(s);
  }
}

/** The thank-you card after a share: slides up, tap or wait 6 s to dismiss. */
export function thanksToast(title, msg) {
  document.querySelector('.thanks-toast')?.remove();
  const badge = h('span', { class: 'badge', 'aria-hidden': 'true' }, heartIcon());
  const el = h('button', { class: 'thanks-toast', type: 'button', role: 'status', 'aria-label': `${title} ${msg} Tap to close.` },
    badge, h('span', { class: 'tt-text' }, h('span', { class: 'tt-title' }, title), h('span', { class: 'tt-msg' }, msg)));
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 380); };
  el.addEventListener('click', close);
  document.body.append(el);
  setTimeout(() => floatHearts(badge, 3), 350);
  setTimeout(close, 6000);
}
