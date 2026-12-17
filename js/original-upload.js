// Uploads one ORIGINAL file, byte-for-byte, into Khen's Google Drive folder.
// This is the single swappable module: if the Drive test fails, this file re-exports
// js/original-upload-firebase.js instead (same signature).
//
// Flow: ask the Apps Script web app to open a resumable session (it checks size, type,
// origin and the upload window), PUT the file to that session in 8 MiB chunks, and on any
// network error ask Drive how much it has and continue from there. Then ask Apps Script
// to make the file viewable by link.
import { APPS_SCRIPT_URL } from './config.js';
import { nextChunk, parseRangeHeader } from './chunking.js';

const MAX_CONSECUTIVE_FAILURES = 8;

export function createDriveUploader({ callScript, put, origin, sleep }) {
  return async function uploadOriginal(file, { guestName, takenAt, onProgress, signal } = {}) {
    const total = file.size;
    const checkAbort = () => { if (signal?.aborted) throw new DOMException('Upload aborted', 'AbortError'); };

    const openSession = async () => {
      const r = await callScript({ action: 'start', name: file.name, mimeType: file.type || 'application/octet-stream', size: total, guestName, takenAt: takenAt?.toISOString(), origin });
      if (!r?.ok) throw new Error(`Upload refused: ${r?.error || 'unknown'}`);
      return r.sessionUrl;
    };

    // Ask Drive how much of the file it already holds. Returns { done, offset, fileId }.
    const status = async (sessionUrl) => {
      const res = await put(sessionUrl, { 'Content-Range': `bytes */${total}` }, null);
      if (res.status === 200 || res.status === 201) return { done: true, fileId: res.json?.id };
      if (res.status === 308) return { done: false, offset: parseRangeHeader(res.header('Range')) };
      if (res.status === 404 || res.status === 410) return { expired: true };
      throw new Error(`Drive status ${res.status}`);
    };

    checkAbort();
    let sessionUrl = await openSession();
    let offset = 0, fileId = null, failures = 0;

    while (!fileId) {
      checkAbort();
      const { start, end } = nextChunk(offset, total);
      try {
        const res = await put(sessionUrl, { 'Content-Range': `bytes ${start}-${end - 1}/${total}` }, file.slice(start, end),
          (sentInChunk) => onProgress?.(Math.min(start + sentInChunk, total), total), signal);
        if (res.status === 200 || res.status === 201) {
          fileId = res.json?.id;
          if (!fileId) throw new Error('Drive did not return a file id');
        } else if (res.status === 308) {
          const r = res.header('Range');
          offset = r ? parseRangeHeader(r) : end; // header can be hidden by CORS; Drive accepted the chunk
        } else {
          throw new Error(`Drive chunk status ${res.status}`);
        }
        failures = 0;
        onProgress?.(fileId ? total : offset, total);
      } catch (err) {
        if (signal?.aborted || err?.name === 'AbortError') throw new DOMException('Upload aborted', 'AbortError');
        if (++failures > MAX_CONSECUTIVE_FAILURES) throw err;
        await sleep(Math.min(30000, 1000 * 2 ** (failures - 1)));
        try {
          const s = await status(sessionUrl);
          if (s.done) fileId = s.fileId;
          else if (s.expired) { sessionUrl = await openSession(); offset = 0; }
          else offset = s.offset;
        } catch { /* still offline: loop and retry */ }
      }
    }

    // Drive can take a moment before a brand-new file is visible to Apps Script: retry.
    let fin = null;
    for (let attempt = 1; attempt <= 5; attempt++) {
      try { fin = await callScript({ action: 'finish', fileId }); } catch { fin = null; }
      if (fin?.ok) break;
      if (attempt < 5) await sleep(1000 * attempt);
    }
    if (!fin?.ok) throw new Error(`Could not finish upload: ${fin?.error || 'unknown'}`);
    return { provider: 'drive', fileId, url: fin.viewUrl };
  };
}

// ---- Browser defaults ----

async function callAppsScript(payload) {
  // text/plain avoids a CORS preflight, which Apps Script cannot answer.
  const res = await fetch(APPS_SCRIPT_URL, { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'text/plain;charset=utf-8' } });
  return res.json();
}

function xhrPut(url, headers, body, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    if (onProgress) xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      let json = null;
      try { json = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      resolve({ status: xhr.status, header: (h) => xhr.getResponseHeader(h), json });
    };
    xhr.onerror = () => reject(new Error('network error'));
    xhr.ontimeout = () => reject(new Error('timeout'));
    xhr.timeout = 120000;
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.onabort = () => reject(new DOMException('Upload aborted', 'AbortError'));
    xhr.send(body);
  });
}

// Waits, but wakes early when the phone comes back online or back to this tab.
function waitForChance(ms) {
  return new Promise((resolve) => {
    const done = () => { clearTimeout(t); removeEventListener('online', done); document.removeEventListener('visibilitychange', vis); resolve(); };
    const vis = () => { if (document.visibilityState === 'visible') done(); };
    const t = setTimeout(done, ms);
    addEventListener('online', done);
    document.addEventListener('visibilitychange', vis);
  });
}

export const uploadOriginal = (file, opts) => createDriveUploader({
  callScript: callAppsScript,
  put: xhrPut,
  origin: location.origin,
  sleep: waitForChance,
})(file, opts);
