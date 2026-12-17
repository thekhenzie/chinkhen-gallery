import { LIMITS } from './config.js';

export function displayName(raw) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  return s ? Array.from(s).slice(0, LIMITS.maxName).join('').trim() : 'A guest';
}

const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'} ago`;

/** "Just now", "5 mins ago", "1 hr ago", "Yesterday", "3 days ago", then "Feb 26". */
export function timeAgo(then, now = new Date()) {
  const s = Math.max(0, (now - then) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return plural(Math.floor(s / 60), 'min');
  if (s < 86400) return plural(Math.floor(s / 3600), 'hr');
  if (s < 2 * 86400) return 'Yesterday';
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} days ago`;
  return dateFmt.format(then);
}

const fullFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
/** "Feb 26, 2027, 3:40 PM" in Manila time. */
export function fullTime(date) { return fullFmt.format(date); }
