import { LIMITS } from './config.js';

export function displayName(raw) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  return s ? Array.from(s).slice(0, LIMITS.maxName).join('').trim() : 'A guest';
}

const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });

export function timeAgo(then, now = new Date()) {
  const s = Math.max(0, (now - then) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return dateFmt.format(then);
}
