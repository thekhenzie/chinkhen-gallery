import { test, before, after } from 'node:test';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, uploadBytes, getBytes } from 'firebase/storage';
import { makeEnv } from './helpers.mjs';

let env;
before(async () => { env = await makeEnv({ storage: true }); });
after(async () => { await env?.cleanup(); });
const jpeg = (n) => new Uint8Array(n);
const st = (uid) => env.authenticatedContext(uid).storage();

test('a guest can upload a small JPEG preview to their own folder', async () => {
  await assertSucceeds(uploadBytes(ref(st('g1'), 'previews/g1/p1/i1-thumb.jpg'), jpeg(1000), { contentType: 'image/jpeg' }));
});

test('a guest cannot upload into another phone\'s folder', async () => {
  await assertFails(uploadBytes(ref(st('g1'), 'previews/g2/p1/i1-thumb.jpg'), jpeg(1000), { contentType: 'image/jpeg' }));
});

test('a 4 MB preview is rejected', async () => {
  await assertFails(uploadBytes(ref(st('g1'), 'previews/g1/p1/big.jpg'), jpeg(4 * 1024 * 1024), { contentType: 'image/jpeg' }));
});

test('previews must be JPEG', async () => {
  await assertFails(uploadBytes(ref(st('g1'), 'previews/g1/p1/x.png'), jpeg(1000), { contentType: 'image/png' }));
});

test('guests cannot read fallback originals', async () => {
  await env.withSecurityRulesDisabled(async (c) => { await uploadBytes(ref(c.storage(), 'originals/g1/p1/o.jpg'), jpeg(10), { contentType: 'image/jpeg' }); });
  await assertFails(getBytes(ref(st('g1'), 'originals/g1/p1/o.jpg')));
});
