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
