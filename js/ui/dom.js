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
