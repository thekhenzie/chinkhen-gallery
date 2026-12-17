import { UPLOAD_OPENS, UPLOAD_CLOSES } from './config.js';

/** 'before' | 'open' | 'closed'. Admins can always upload (for testing); a dress-rehearsal
 *  switch (settings/rehearsal.until, set by the admin) opens uploads early while it lasts. */
export function isUploadOpen(now, { isAdmin = false, rehearsalUntil = null, hidden = false } = {}) {
  if (isAdmin) return 'open';
  if (hidden) return 'hidden';
  if (rehearsalUntil && now < rehearsalUntil) return 'open';
  if (now < UPLOAD_OPENS) return 'before';
  if (now > UPLOAD_CLOSES) return 'closed';
  return 'open';
}

/** Album status on the admin page. 'auto': opens and closes on the wedding dates.
 *  'open': guests can view and share now, until uploads close. 'hidden': guests see only the cover.
 *  Stored in settings/rehearsal as { until, hidden }, which the rules and the upload script read. */
export function siteSettingsFor(mode) {
  if (mode === 'open') return { until: UPLOAD_CLOSES, hidden: false };
  return { until: new Date(0), hidden: mode === 'hidden' };
}
export function siteMode(settings, now = new Date()) {
  if (settings?.hidden) return 'hidden';
  if (settings?.until && settings.until > now) return 'open';
  return 'auto';
}
