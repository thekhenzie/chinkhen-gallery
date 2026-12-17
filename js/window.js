import { UPLOAD_OPENS, UPLOAD_CLOSES } from './config.js';

/** 'before' | 'open' | 'closed'. Admins can always upload (for testing). */
export function isUploadOpen(now, { isAdmin = false } = {}) {
  if (isAdmin) return 'open';
  if (now < UPLOAD_OPENS) return 'before';
  if (now > UPLOAD_CLOSES) return 'closed';
  return 'open';
}
