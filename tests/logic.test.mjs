import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { isUploadOpen } from '../js/window.js';
import { validateFile, validatePost } from '../js/validate.js';
import { driveFileName } from '../js/naming.js';
import { displayName, timeAgo } from '../js/format.js';
import { mosaicLayout } from '../js/mosaic.js';

const d = (s) => new Date(s);

test('upload window: before, open, closed, and admins always open', () => {
  assert.equal(isUploadOpen(d('2027-02-25T23:59:59+08:00'), { isAdmin: false }), 'before');
  assert.equal(isUploadOpen(d('2027-02-26T00:00:00+08:00'), { isAdmin: false }), 'open');
  assert.equal(isUploadOpen(d('2027-03-26T23:59:59+08:00'), { isAdmin: false }), 'open');
  assert.equal(isUploadOpen(d('2027-03-27T00:00:00+08:00'), { isAdmin: false }), 'closed');
  assert.equal(isUploadOpen(d('2027-03-27T00:00:00+08:00'), { isAdmin: true }), 'open');
});

test('videos over 3 minutes are rejected, exactly 3 minutes is fine', () => {
  assert.deepEqual(validateFile({ type: 'video/mp4', size: 5e8, durationSec: 181 }), { ok: false, reason: 'too_long' });
  assert.deepEqual(validateFile({ type: 'video/mp4', size: 5e8, durationSec: 180 }), { ok: true });
});

test('a video whose length cannot be read is accepted if under 2 GB', () => {
  assert.deepEqual(validateFile({ type: 'video/mp4', size: 1e9, durationSec: null }), { ok: true });
});

test('files over 2 GB are rejected', () => {
  assert.deepEqual(validateFile({ type: 'video/mp4', size: 2 * 1024 ** 3 + 1, durationSec: 60 }), { ok: false, reason: 'too_large' });
});

test('HEIC photos are accepted, zip files are not', () => {
  assert.deepEqual(validateFile({ type: 'image/heic', size: 3e6, durationSec: null }), { ok: true });
  assert.deepEqual(validateFile({ type: 'application/zip', size: 3e6, durationSec: null }), { ok: false, reason: 'bad_type' });
});

test('a post needs 1 to 20 files', () => {
  assert.deepEqual(validatePost(new Array(21).fill({})), { ok: false, reason: 'too_many' });
  assert.deepEqual(validatePost([]), { ok: false, reason: 'empty' });
  assert.deepEqual(validatePost(new Array(20).fill({})), { ok: true });
});

test('drive file names strip slashes, symbols and emoji from guest names', () => {
  const n = driveFileName(d('2027-02-26T07:30:12Z'), 'Jerome 🥂 / best man', 'IMG_1.JPG');
  const guest = n.split('_')[1];
  assert.doesNotMatch(guest, /[\/\\:*?"<>|]/);
  assert.doesNotMatch(guest, /🥂/);
  assert.equal(guest, 'Jerome-best-man');
});

test('drive file names cut long guest names to 40 characters and keep ñ', () => {
  assert.equal(driveFileName(d('2027-02-26T07:30:12Z'), 'x'.repeat(200), 'a.jpg').split('_')[1].length, 40);
  assert.equal(driveFileName(d('2027-02-26T07:30:12Z'), 'Ryan Cañares', 'a.jpg').split('_')[1], 'Ryan-Cañares');
});

test('blank guest name becomes "guest" in the file name', () => {
  assert.equal(driveFileName(d('2027-02-26T07:30:12Z'), '   ', 'a.jpg'), '20270226-153012_guest_a.jpg');
});

test('page and Apps Script build identical drive names', () => {
  const ctx = {};
  vm.runInNewContext(readFileSync(new URL('../apps-script/lib.gs', import.meta.url), 'utf8'), ctx);
  const samples = [
    [d('2027-02-26T07:30:12Z'), 'Tita Marites', 'IMG_1234.HEIC'],
    [d('2027-02-26T15:59:59Z'), 'Jerome 🥂 / best man', 'IMG_1.JPG'],
    [d('2027-03-01T00:00:00Z'), '', 'video.mov'],
    [d('2027-02-26T07:30:12Z'), 'Ryan Cañares', 'a:b?.jpg'],
    [d('2027-02-26T07:30:12Z'), 'x'.repeat(200), 'a.jpg'],
  ];
  for (const s of samples) assert.equal(driveFileName(...s), ctx.buildDriveName(...s));
});

test('display name: blank shows "A guest", whitespace collapsed, max 40', () => {
  assert.equal(displayName('   '), 'A guest');
  assert.equal(displayName('  Tita   Marites '), 'Tita Marites');
  assert.equal(displayName('y'.repeat(60)).length, 40);
});

test('time ago', () => {
  const now = d('2027-02-26T12:00:00+08:00');
  assert.equal(timeAgo(d('2027-02-26T11:59:40+08:00'), now), 'Just now');
  assert.equal(timeAgo(d('2027-02-26T11:59:00+08:00'), now), '1 min ago');
  assert.equal(timeAgo(d('2027-02-26T11:55:00+08:00'), now), '5 mins ago');
  assert.equal(timeAgo(d('2027-02-26T11:00:00+08:00'), now), '1 hr ago');
  assert.equal(timeAgo(d('2027-02-26T10:00:00+08:00'), now), '2 hrs ago');
  assert.equal(timeAgo(d('2027-02-25T11:00:00+08:00'), now), 'Yesterday');
  assert.equal(timeAgo(d('2027-02-23T12:00:00+08:00'), now), '3 days ago');
  assert.equal(timeAgo(d('2027-02-26T12:00:00+08:00'), d('2027-03-20T12:00:00+08:00')), 'Feb 26');
});

test('mosaic layouts', () => {
  assert.deepEqual(mosaicLayout(1), { tiles: [{ index: 0, span: 'full' }], extra: 0 });
  assert.deepEqual(mosaicLayout(3).tiles.map((t) => t.span), ['tall', 'half', 'half']);
  const nine = mosaicLayout(9);
  assert.equal(nine.tiles.length, 4);
  assert.equal(nine.extra, 5);
});

test('rehearsal switch opens uploads early only while it lasts', () => {
  const now = d('2027-02-10T12:00:00+08:00');
  assert.equal(isUploadOpen(now, { rehearsalUntil: d('2027-02-10T18:00:00+08:00') }), 'open');
  assert.equal(isUploadOpen(now, { rehearsalUntil: d('2027-02-10T11:00:00+08:00') }), 'before');
  assert.equal(isUploadOpen(now, { rehearsalUntil: null }), 'before');
});

import { fitText } from '../js/validate.js';
test('fitText trims to the database length without splitting an emoji in half', () => {
  assert.equal(fitText('abc', 40), 'abc');
  assert.equal(fitText('  Tita Lorna  ', 40), 'Tita Lorna');
  const t = fitText('😀'.repeat(30), 41);
  assert.equal(t.length, 40);
  assert.equal(t, '😀'.repeat(20));
  assert.equal(fitText(null, 40), '');
});

import { withType, validateFile as vf } from '../js/validate.js';
test('files a phone hands over without a type get one from their extension, so they are not refused', () => {
  const heic = withType(new File([new Uint8Array(5)], 'IMG_20270226.HEIC', { type: '' }));
  assert.equal(heic.type, 'image/heic');
  assert.equal(heic.name, 'IMG_20270226.HEIC');
  assert.equal(heic.size, 5);
  assert.equal(vf({ type: heic.type, size: heic.size, durationSec: null }).ok, true);
  assert.equal(withType(new File([], 'clip.MOV', { type: '' })).type, 'video/quicktime');
  assert.equal(withType(new File([], 'v.mp4', { type: '' })).type, 'video/mp4');
  const typed = new File([], 'a.jpg', { type: 'image/jpeg' });
  assert.equal(withType(typed), typed);
  assert.equal(withType(new File([], 'notes.txt', { type: '' })).type, '');
});

import { readFileSync as readSrc } from 'node:fs';
test('viewer only uses scroll behaviors every iPhone Safari accepts (older ones throw on "instant")', () => {
  const src = readSrc(new URL('../js/ui/viewer.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /behavior:[^}]*'instant'/);
});

test('album status: hidden beats everything for guests; "open now" opens before the wedding', () => {
  const now = d('2026-12-17T12:00:00+08:00');
  assert.equal(isUploadOpen(now, { hidden: true, rehearsalUntil: d('2027-03-26T23:59:59+08:00') }), 'hidden');
  assert.equal(isUploadOpen(d('2027-02-27T12:00:00+08:00'), { hidden: true }), 'hidden');
  assert.equal(isUploadOpen(now, { hidden: true, isAdmin: true }), 'open');
  assert.equal(isUploadOpen(now, { rehearsalUntil: d('2027-03-26T23:59:59+08:00') }), 'open');
});

import { siteMode, siteSettingsFor } from '../js/window.js';
test('album status switch: three modes map to the settings doc and back', () => {
  const now = d('2026-12-17T12:00:00+08:00');
  for (const mode of ['auto', 'open', 'hidden']) assert.equal(siteMode(siteSettingsFor(mode), now), mode);
  assert.equal(siteSettingsFor('open').until.getTime(), d('2027-03-26T23:59:59+08:00').getTime());
  assert.equal(siteMode({ until: d('2026-12-18T12:00:00+08:00'), hidden: false }, now), 'open'); // an old 24h rehearsal
  assert.equal(siteMode(null, now), 'auto');
});

import { fullTime } from '../js/format.js';
test('fullTime gives the Manila date and time of an upload', () => {
  assert.equal(fullTime(d('2027-02-26T07:40:00Z')), 'Feb 26, 2027, 3:40 PM');
});

import { createMyPosts } from '../js/mine.js';
test('this phone remembers its own posts: "(You)" and a running total', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const mine = createMyPosts(storage);
  assert.deepEqual(mine.totals(), { posts: 0, photos: 0, videos: 0 });
  mine.remember({ id: 'P1', photos: 3, videos: 1 });
  mine.remember({ id: 'P1', photos: 3, videos: 1 }); // same post twice counts once
  mine.remember({ id: 'P2', photos: 2, videos: 0 });
  const again = createMyPosts(storage); // a later visit
  assert.deepEqual(again.totals(), { posts: 2, photos: 5, videos: 1 });
  assert.equal(again.isMine({ id: 'P2', authorUid: 'someone' }, 'me'), true);
  assert.equal(again.isMine({ id: 'P9', authorUid: 'me' }, 'me'), true); // same phone, posted before this was remembered
  assert.equal(again.isMine({ id: 'P9', authorUid: 'other' }, 'me'), false);
  const broken = createMyPosts({ getItem: () => '{not json', setItem: () => { throw new Error('private mode'); } });
  assert.deepEqual(broken.totals(), { posts: 0, photos: 0, videos: 0 });
  broken.remember({ id: 'X', photos: 1, videos: 0 }); // must not throw
});
