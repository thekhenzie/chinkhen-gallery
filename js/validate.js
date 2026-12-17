import { LIMITS } from './config.js';

export function validateFile({ type, size, durationSec }) {
  if (!/^(image|video)\//.test(type || '')) return { ok: false, reason: 'bad_type' };
  if (size > LIMITS.maxBytes) return { ok: false, reason: 'too_large' };
  // Length is the real video limit. If the browser can't read it, accept (size cap still applies).
  if (type.startsWith('video/') && durationSec != null && durationSec > LIMITS.maxVideoSec + 0.5) return { ok: false, reason: 'too_long' };
  return { ok: true };
}

export function validatePost(files) {
  if (!files.length) return { ok: false, reason: 'empty' };
  if (files.length > LIMITS.maxFiles) return { ok: false, reason: 'too_many' };
  return { ok: true };
}

/** Trim text to `max` UTF-16 units (what the database rules count), never splitting an emoji. */
export function fitText(s, max) {
  let t = String(s ?? '').trim();
  if (t.length <= max) return t;
  t = t.slice(0, max);
  const last = t.charCodeAt(t.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) t = t.slice(0, -1); // half of a surrogate pair
  return t.replace(/\u200d$/, '').trim(); // don't leave a dangling emoji joiner
}

const TYPE_BY_EXT = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif', avif: 'image/avif', dng: 'image/x-adobe-dng',
  mov: 'video/quicktime', mp4: 'video/mp4', m4v: 'video/x-m4v', '3gp': 'video/3gpp', webm: 'video/webm', mkv: 'video/x-matroska',
};
/** Some Android pickers give files no type. Label them from the extension (no bytes are copied). */
export function withType(file) {
  if (file.type) return file;
  const type = TYPE_BY_EXT[String(file.name).split('.').pop().toLowerCase()];
  return type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}
