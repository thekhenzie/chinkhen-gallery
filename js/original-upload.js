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

// `resume` is a per-file object the caller keeps between attempts: it remembers the Drive
// session and the finished file id, so a retry continues instead of starting from byte 0.
// `isOffline()` true means a failure is the phone's signal, not Drive: it doesn't use up retries.
export function createDriveUploader({ callScript, put, origin, sleep, isOffline = () => false }) {
  return async function uploadOriginal(file, { guestName, takenAt, onProgress, signal, resume = {} } = {}) {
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
    let fileId = resume.fileId || null;
    let offset = 0, failures = 0;
    let sessionUrl = resume.sessionUrl;
    if (!fileId && sessionUrl) { // a retry: ask Drive what it already has
      try {
        const s = await status(sessionUrl);
        if (s.done) fileId = s.fileId;
        else if (s.expired) sessionUrl = null;
        else offset = s.offset;
      } catch { /* checked again by the loop below */ }
    }
    if (!fileId && !sessionUrl) sessionUrl = resume.sessionUrl = await openSession();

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
        if (isOffline()) await sleep(30000); // no signal: wait for it without using up retries
        else {
          if (++failures > MAX_CONSECUTIVE_FAILURES) throw err;
          await sleep(Math.min(30000, 1000 * 2 ** (failures - 1)));
        }
        try {
          const s = await status(sessionUrl);
          if (s.done) fileId = s.fileId;
          else if (s.expired) { sessionUrl = resume.sessionUrl = await openSession(); offset = 0; }
          else {
            if (s.offset > offset) failures = 0; // Drive is still receiving: slow, not broken
            offset = s.offset;
          }
        } catch { /* still offline: loop and retry */ }
      }
    }

    resume.fileId = fileId;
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
    // Give up only when nothing has moved for a minute: slow venue Wi-Fi is fine.
    let stall;
    const arm = () => { clearTimeout(stall); stall = setTimeout(() => xhr.abort(), 60000); };
    xhr.upload.onprogress = (e) => { arm(); onProgress?.(e.loaded); };
    xhr.upload.onload = arm; // waiting for Drive's reply after the last byte
    xhr.onload = () => {
      clearTimeout(stall);
      let json = null;
      try { json = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      resolve({ status: xhr.status, header: (h) => xhr.getResponseHeader(h), json });
    };
    xhr.onerror = () => { clearTimeout(stall); reject(new Error('network error')); };
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    // An abort we caused by stalling is a network failure (retry); one the guest caused is final.
    xhr.onabort = () => { clearTimeout(stall); reject(signal?.aborted ? new DOMException('Upload aborted', 'AbortError') : new Error('stalled')); };
    xhr.send(body);
    arm();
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
  isOffline: () => navigator.onLine === false,
})(file, opts);
