import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDriveUploader } from '../js/original-upload.js';
import { CHUNK_SIZE } from '../js/chunking.js';

// A fake Drive resumable session: stores bytes, can be told to drop the next request.
function fakeDrive(total, { dropOnce = false, hideRange = false } = {}) {
  let stored = 0, dropped = !dropOnce;
  const calls = [];
  const put = async (url, headers, body, onProgress) => {
    const cr = headers['Content-Range'];
    calls.push(cr);
    if (cr.startsWith('bytes */')) {
      if (stored >= total) return { status: 200, header: () => null, json: { id: 'FILE1' } };
      return { status: 308, header: (h) => (h === 'Range' && stored && !hideRange ? `bytes=0-${stored - 1}` : null) };
    }
    const [, s, e] = /bytes (\d+)-(\d+)\//.exec(cr).map(Number);
    if (s !== stored) return { status: 400, header: () => null };
    if (!dropped && s > 0) { dropped = true; throw new Error('network down'); }
    stored = e + 1;
    onProgress?.(body.size ?? body.byteLength ?? (e - s + 1));
    if (stored >= total) return { status: 200, header: () => null, json: { id: 'FILE1' } };
    return { status: 308, header: (h) => (h === 'Range' && !hideRange ? `bytes=0-${stored - 1}` : null) };
  };
  return { put, calls, get stored() { return stored; } };
}

function deps(drive) {
  const posts = [];
  return {
    posts,
    callScript: async (payload) => {
      posts.push(payload);
      if (payload.action === 'start') return { ok: true, sessionUrl: 'https://upload.example/session' };
      if (payload.action === 'finish') return { ok: true, fileId: payload.fileId, viewUrl: `https://drive.google.com/file/d/${payload.fileId}/view` };
    },
    put: drive.put,
    origin: 'https://gallery.chinkhen.site',
    sleep: async () => {},
  };
}

const file = (size) => ({ name: 'IMG_9.MOV', type: 'video/quicktime', size, slice: (a, b) => ({ size: b - a }) });

test('uploads a 20 MB file in three chunks and finishes', async () => {
  const total = 20_000_000, drive = fakeDrive(total), d = deps(drive);
  const up = createDriveUploader(d);
  const res = await up(file(total), { guestName: 'Jerome', takenAt: new Date('2027-02-26T07:00:00Z') });
  assert.deepEqual(res, { provider: 'drive', fileId: 'FILE1', url: 'https://drive.google.com/file/d/FILE1/view' });
  assert.equal(drive.calls.length, 3);
  assert.equal(d.posts[0].action, 'start');
  assert.equal(d.posts[0].size, total);
  assert.equal(d.posts.at(-1).action, 'finish');
});

test('after a dropped connection it asks Drive what it has and resumes from there, not from 0', async () => {
  const total = 3 * CHUNK_SIZE, drive = fakeDrive(total, { dropOnce: true }), d = deps(drive);
  const res = await createDriveUploader(d)(file(total), { guestName: 'A', takenAt: new Date() });
  assert.equal(res.fileId, 'FILE1');
  const statusIdx = drive.calls.findIndex((c) => c.startsWith('bytes */'));
  assert.ok(statusIdx > 0, 'queried status after the drop');
  assert.equal(drive.calls[statusIdx + 1], `bytes ${CHUNK_SIZE}-${2 * CHUNK_SIZE - 1}/${total}`);
  assert.equal(d.posts.filter((p) => p.action === 'start').length, 1, 'same session reused');
});

test('if the Range header cannot be read after a successful chunk, it still advances (no infinite loop)', async () => {
  const total = 2 * CHUNK_SIZE + 5, drive = fakeDrive(total, { hideRange: true }), d = deps(drive);
  const res = await createDriveUploader(d)(file(total), { guestName: 'A', takenAt: new Date() });
  assert.equal(res.fileId, 'FILE1');
  assert.equal(drive.calls.length, 3);
});

test('reports progress up to the total size', async () => {
  const total = 10_000_000, drive = fakeDrive(total), d = deps(drive);
  let last = 0;
  await createDriveUploader(d)(file(total), { guestName: 'A', takenAt: new Date(), onProgress: (sent, t) => { last = sent; assert.equal(t, total); } });
  assert.equal(last, total);
});

test('a refused start (e.g. too large) rejects with the server reason', async () => {
  const d = deps(fakeDrive(1));
  d.callScript = async () => ({ ok: false, error: 'too_large' });
  await assert.rejects(createDriveUploader(d)(file(5), { guestName: 'A', takenAt: new Date() }), /too_large/);
});

test('aborting stops the upload', async () => {
  const total = 3 * CHUNK_SIZE, d = deps(fakeDrive(total));
  const ac = new AbortController(); ac.abort();
  await assert.rejects(createDriveUploader(d)(file(total), { guestName: 'A', takenAt: new Date(), signal: ac.signal }), /abort/i);
});

test('finishing retries when Drive has not caught up with a brand-new file yet', async () => {
  const total = 10, d = deps(fakeDrive(total));
  let finishCalls = 0;
  const base = d.callScript;
  d.callScript = async (p) => {
    if (p.action === 'finish' && ++finishCalls < 3) return { ok: false, error: 'server_error' };
    return base(p);
  };
  const res = await createDriveUploader(d)(file(total), { guestName: 'A', takenAt: new Date() });
  assert.equal(res.fileId, 'FILE1');
  assert.equal(finishCalls, 3);
});

// A Drive whose network can be switched off. While off, every request throws.
function switchableDrive(total, { keepBytesButLoseReply = false } = {}) {
  let stored = 0;
  const calls = [];
  const s = { online: true };
  const put = async (url, headers, body, onProgress) => {
    const cr = headers['Content-Range'];
    calls.push(cr);
    if (!s.online) throw new Error('offline');
    if (cr.startsWith('bytes */')) {
      if (stored >= total) return { status: 200, header: () => null, json: { id: 'FILE1' } };
      return { status: 308, header: (h) => (h === 'Range' && stored ? `bytes=0-${stored - 1}` : null) };
    }
    const [, st, e] = /bytes (\d+)-(\d+)\//.exec(cr).map(Number);
    if (st !== stored) return { status: 400, header: () => null };
    stored = e + 1;
    if (keepBytesButLoseReply && stored < total) throw new Error('timeout'); // Drive got it, the reply never came
    if (stored >= total) return { status: 200, header: () => null, json: { id: 'FILE1' } };
    return { status: 308, header: (h) => (h === 'Range' ? `bytes=0-${stored - 1}` : null) };
  };
  return Object.defineProperties(Object.assign(s, { put, calls }), { stored: { get: () => stored } });
}

test('retrying the same file after a long dead zone continues in the same Drive session, not from byte 0', async () => {
  const total = 4 * CHUNK_SIZE, drive = switchableDrive(total), d = deps(drive);
  const up = createDriveUploader(d);
  const resume = {};
  let chunks = 0;
  await assert.rejects(up(file(total), { resume, onProgress: () => { if (++chunks === 2) drive.online = false; } }));
  const had = drive.stored;
  assert.ok(had > 0);
  drive.online = true;
  drive.calls.length = 0;
  const res = await up(file(total), { resume });
  assert.equal(res.fileId, 'FILE1');
  assert.equal(d.posts.filter((p) => p.action === 'start').length, 1, 'no second Drive session');
  assert.ok(!drive.calls.some((c) => c.startsWith('bytes 0-')), 'never re-sent from byte 0');
});

test('time spent offline does not use up the retries', async () => {
  const total = 2 * CHUNK_SIZE, drive = switchableDrive(total), d = deps(drive);
  let offlineChecks = 0;
  d.isOffline = () => !drive.online;
  d.sleep = async () => { if (++offlineChecks === 30) drive.online = true; };
  drive.online = false;
  const res = await createDriveUploader(d)(file(total), {});
  assert.equal(res.fileId, 'FILE1');
});

test('slow connection: when Drive keeps receiving bytes, lost replies do not count as failures', async () => {
  const total = 12 * CHUNK_SIZE, drive = switchableDrive(total, { keepBytesButLoseReply: true }), d = deps(drive);
  const res = await createDriveUploader(d)(file(total), {});
  assert.equal(res.fileId, 'FILE1');
});

test('a file Drive already finished is not uploaded again when only the last step failed', async () => {
  const total = CHUNK_SIZE, drive = switchableDrive(total), d = deps(drive);
  const realScript = d.callScript;
  let finishOk = false;
  d.callScript = async (p) => (p.action === 'finish' && !finishOk ? { ok: false, error: 'server_error' } : realScript(p));
  const resume = {};
  await assert.rejects(createDriveUploader(d)(file(total), { resume }));
  finishOk = true;
  drive.calls.length = 0;
  const res = await createDriveUploader(d)(file(total), { resume });
  assert.equal(res.fileId, 'FILE1');
  assert.equal(drive.calls.length, 0, 'no bytes sent again');
});
