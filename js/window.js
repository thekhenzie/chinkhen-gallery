import { UPLOAD_OPENS, UPLOAD_CLOSES } from './config.js';

/** 'before' | 'open' | 'closed'. Admins can always upload (for testing); a dress-rehearsal
 *  switch (settings/rehearsal.until, set by the admin) opens uploads early while it lasts. */
export function isUploadOpen(now, { isAdmin = false, rehearsalUntil = null } = {}) {
  if (isAdmin) return 'open';
  if (rehearsalUntil && now < rehearsalUntil) return 'open';
  if (now < UPLOAD_OPENS) return 'before';
  if (now > UPLOAD_CLOSES) return 'closed';
  return 'open';
}
