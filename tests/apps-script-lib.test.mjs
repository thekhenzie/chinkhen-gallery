import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = {};
vm.runInNewContext(readFileSync(new URL('../apps-script/lib.gs', import.meta.url), 'utf8'), ctx);
const { checkStart, buildDriveName } = ctx;

const cfg = {
  ALLOWED_ORIGINS: ['https://gallery.chinkhen.site', 'http://localhost:8080'],
  MAX_BYTES: 2 * 1024 ** 3,
  OPENS: new Date('2027-02-26T00:00:00+08:00'),
  CLOSES: new Date('2027-03-26T23:59:59+08:00'),
  ADMIN_OVERRIDE_UNTIL: null,
};
const inWindow = new Date('2027-02-26T15:00:00+08:00');
const ok = { name: 'IMG_1.MOV', mimeType: 'video/quicktime', size: 1.9 * 1024 ** 3, origin: 'https://gallery.chinkhen.site' };

test('accepts a 1.9 GB video inside the window', () => {
  assert.deepEqual({ ...checkStart(ok, inWindow, cfg) }, { ok: true });
});

test('rejects a file one byte over 2 GB', () => {
  assert.equal(checkStart({ ...ok, size: 2 * 1024 ** 3 + 1 }, inWindow, cfg).error, 'too_large');
});

test('rejects non-photo, non-video files', () => {
  assert.equal(checkStart({ ...ok, mimeType: 'application/pdf' }, inWindow, cfg).error, 'bad_type');
});

test('rejects unknown origins', () => {
  assert.equal(checkStart({ ...ok, origin: 'https://evil.example' }, inWindow, cfg).error, 'bad_origin');
});

test('rejects uploads after the window closes', () => {
  assert.equal(checkStart(ok, new Date('2027-03-27T00:00:00+08:00'), cfg).error, 'closed');
});

test('rejects uploads before the window opens', () => {
  assert.equal(checkStart(ok, new Date('2027-02-25T23:59:59+08:00'), cfg).error, 'closed');
});

test('admin override allows uploads before the window (rehearsal)', () => {
  const c = { ...cfg, ADMIN_OVERRIDE_UNTIL: new Date('2027-02-20T00:00:00+08:00') };
  assert.equal(checkStart(ok, new Date('2027-02-10T12:00:00+08:00'), c).ok, true);
});

test('Drive name uses Manila time, guest name and original file name', () => {
  assert.equal(buildDriveName(new Date('2027-02-26T07:30:12Z'), 'Tita Marites', 'IMG_1234.HEIC'),
    '20270226-153012_Tita-Marites_IMG_1234.HEIC');
});
