// Gallery upload relay. Deploy as a Web app: Execute as "Me", access "Anyone".
// Script properties: FOLDER_ID (required), ADMIN_OVERRIDE_UNTIL (optional ISO date; normally leave it
// unset and use the rehearsal switch on the admin page, which this script reads from Firestore).
// Pure helpers (checkStart, buildDriveName) live in lib.gs.

function getConfig_() {
  var p = PropertiesService.getScriptProperties();
  var override = p.getProperty('ADMIN_OVERRIDE_UNTIL');
  return {
    FOLDER_ID: p.getProperty('FOLDER_ID'),
    ALLOWED_ORIGINS: ['https://gallery.chinkhen.site', 'http://localhost:8080'],
    MAX_BYTES: 2 * 1024 * 1024 * 1024,
    OPENS: new Date('2027-02-26T00:00:00+08:00'),
    CLOSES: new Date('2027-03-26T23:59:59+08:00'),
    ADMIN_OVERRIDE_UNTIL: override ? new Date(override) : null,
    REHEARSAL_UNTIL: getRehearsalUntil_(),
  };
}

// Reads the rehearsal switch the admin page sets. Cached for a minute; if Firestore can't be
// reached, uploads stay limited to the real window.
function getRehearsalUntil_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('rehearsal');
  if (hit !== null) return hit ? new Date(hit) : null;
  var until = null;
  try {
    var res = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/chinkhen-gallery/databases/(default)/documents/settings/rehearsal', { muteHttpExceptions: true });
    until = rehearsalUntilFromDoc(JSON.parse(res.getContentText()));
  } catch (e) { until = null; }
  cache.put('rehearsal', until ? until.toISOString() : '', 60);
  return until;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    if (req.action === 'start') return json_(start_(req));
    if (req.action === 'finish') return json_(finish_(req));
    return json_({ ok: false, error: 'bad_action' });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server_error' });
  }
}

function start_(req) {
  var cfg = getConfig_();
  var check = checkStart(req, new Date(), cfg);
  if (!check.ok) return check;
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: {
      Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
      'X-Upload-Content-Type': req.mimeType,
      'X-Upload-Content-Length': String(req.size),
      // Setting Origin is what lets the guest's browser PUT straight to the session URL.
      Origin: req.origin,
    },
    payload: JSON.stringify({ name: buildDriveName(new Date(), req.guestName, req.name), parents: [cfg.FOLDER_ID] }),
    muteHttpExceptions: true,
  });
  var headers = res.getAllHeaders();
  var location = headers.Location || headers.location;
  if (res.getResponseCode() !== 200 || !location) {
    console.error('session start failed', res.getResponseCode(), res.getContentText());
    return { ok: false, error: 'drive_error' };
  }
  return { ok: true, sessionUrl: location };
}

function finish_(req) {
  var cfg = getConfig_();
  var file = DriveApp.getFileById(String(req.fileId));
  var parents = file.getParents(), inFolder = false;
  while (parents.hasNext()) if (parents.next().getId() === cfg.FOLDER_ID) inFolder = true;
  if (!inFolder) return { ok: false, error: 'not_in_folder' };
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { ok: true, fileId: file.getId(), viewUrl: 'https://drive.google.com/file/d/' + file.getId() + '/view' };
}

// Run once from the editor to grant permissions.
function authorize() { DriveApp.getRootFolder(); UrlFetchApp.fetch('https://www.google.com'); }
