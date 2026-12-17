// Pure helpers shared by Code.gs. Plain JS (no imports) so Node tests can load it too.
// buildDriveName must stay identical to js/naming.js driveFileName (a test checks this).

var MANILA_OFFSET_MS = 8 * 60 * 60 * 1000; // Philippines has no daylight saving

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

function cleanSegment_(s, maxLen) {
  var out = String(s || '')
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s._-]/gu, '')   // drops emoji, slashes and other symbols
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return Array.from(out).slice(0, maxLen).join('').replace(/-+$/, '');
}

function buildDriveName(date, guestName, originalName) {
  var d = new Date(date.getTime() + MANILA_OFFSET_MS);
  var stamp = d.getUTCFullYear() + pad2_(d.getUTCMonth() + 1) + pad2_(d.getUTCDate()) + '-' +
    pad2_(d.getUTCHours()) + pad2_(d.getUTCMinutes()) + pad2_(d.getUTCSeconds());
  var guest = cleanSegment_(guestName, 40) || 'guest';
  var file = String(originalName || 'file').replace(/[\/\\:*?"<>|\u0000-\u001f]/g, '').trim() || 'file';
  return stamp + '_' + guest + '_' + file;
}

function checkStart(req, now, cfg) {
  if (cfg.ALLOWED_ORIGINS.indexOf(req.origin) === -1) return { ok: false, error: 'bad_origin' };
  if (!/^(image|video)\//.test(String(req.mimeType || ''))) return { ok: false, error: 'bad_type' };
  if (!(req.size > 0) || req.size > cfg.MAX_BYTES) return { ok: false, error: 'too_large' };
  var t = now.getTime();
  var override = (cfg.ADMIN_OVERRIDE_UNTIL && t < cfg.ADMIN_OVERRIDE_UNTIL.getTime())
    || (cfg.REHEARSAL_UNTIL && t < cfg.REHEARSAL_UNTIL.getTime());
  if (!override && (t < cfg.OPENS.getTime() || t > cfg.CLOSES.getTime())) return { ok: false, error: 'closed' };
  return { ok: true };
}

// The admin page's rehearsal switch lives in Firestore (settings/rehearsal, readable by anyone).
// Given the Firestore REST response for that document, return its end time, or null.
function rehearsalUntilFromDoc(doc) {
  var v = doc && doc.fields && doc.fields.until && doc.fields.until.timestampValue;
  if (!v) return null;
  var d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}
