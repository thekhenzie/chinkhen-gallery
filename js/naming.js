// Must stay identical to buildDriveName in apps-script/lib.gs (tests/logic.test.mjs checks).
const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000; // Philippines has no daylight saving
const pad2 = (n) => String(n).padStart(2, '0');

function cleanSegment(s, maxLen) {
  const out = String(s || '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s._-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return Array.from(out).slice(0, maxLen).join('').replace(/-+$/, '');
}

export function driveFileName(date, guestName, originalName) {
  const d = new Date(date.getTime() + MANILA_OFFSET_MS);
  const stamp = `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}-${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}`;
  const guest = cleanSegment(guestName, 40) || 'guest';
  const file = String(originalName || 'file').replace(/[\/\\:*?"<>|\u0000-\u001f]/g, '').trim() || 'file';
  return `${stamp}_${guest}_${file}`;
}
