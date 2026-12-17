import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, writeBatch, collection, query, where, serverTimestamp, increment } from 'firebase/firestore';
import { makeEnv, guest, admin, OPEN_MS, CLOSE_MS } from './helpers.mjs';
import { UPLOAD_OPENS, UPLOAD_CLOSES, ADMIN_EMAILS } from '../../js/config.js';

let env, closedEnv;
before(async () => { env = await makeEnv(); closedEnv = await makeEnv({ window: 'closed' }); });
after(async () => { await env?.cleanup(); await closedEnv?.cleanup(); });

const post = (uid = 'guest1', extra = {}) => ({ guestName: 'Jerome', caption: 'Finally!', authorUid: uid, itemCount: 1, photoCount: 1, videoCount: 0, hidden: false, createdAt: serverTimestamp(), ...extra });
const item = (postId, uid = 'guest1', extra = {}) => ({ postId, authorUid: uid, kind: 'photo', order: 0, thumbPath: 't', displayPath: 'd', posterPath: null, driveFileId: 'Fabcdefghijkl', originalUrl: 'https://drive.google.com/file/d/Fabcdefghijkl/view', width: 10, height: 10, durationSec: null, likeCount: 0, hidden: false, createdAt: serverTimestamp(), ...extra });

async function seed(e, id, { hidden = false, itemHidden = false, likeCount = 0 } = {}) {
  await e.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'posts', id), { ...post('someone'), hidden, createdAt: new Date() });
    await setDoc(doc(db, 'items', id + '-i'), { ...item(id, 'someone'), hidden: itemHidden, likeCount, createdAt: new Date() });
  });
}

function createPostBatch(db, id, uid = 'guest1', p = {}, i = {}) {
  const b = writeBatch(db);
  b.set(doc(db, 'posts', id), post(uid, p));
  b.set(doc(db, 'items', id + '-i'), item(id, uid, i));
  return b.commit();
}

test('rules window literals match js/config.js dates', () => {
  assert.equal(OPEN_MS, UPLOAD_OPENS.getTime());
  assert.equal(CLOSE_MS, UPLOAD_CLOSES.getTime());
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.ok(rules.includes(`timestamp.value(${OPEN_MS})`) && rules.includes(`timestamp.value(${CLOSE_MS})`));
  for (const e of ADMIN_EMAILS) assert.ok(rules.includes(`'${e}'`), 'admin email listed in rules');
});

test('a guest can create a post with its items in one batch', async () => {
  await assertSucceeds(createPostBatch(guest(env), 'p-ok'));
});

test('a guest cannot read a hidden post', async () => {
  await seed(env, 'p-hidden', { hidden: true });
  await assertFails(getDoc(doc(guest(env), 'posts', 'p-hidden')));
});

test('a guest can read a visible post', async () => {
  await seed(env, 'p-vis');
  await assertSucceeds(getDoc(doc(guest(env), 'posts', 'p-vis')));
});

test('a guest cannot list posts without filtering out hidden ones', async () => {
  await assertFails(getDocs(collection(guest(env), 'posts')));
  await assertSucceeds(getDocs(query(collection(guest(env), 'posts'), where('hidden', '==', false))));
});

test('a guest cannot read a hidden item inside a visible post', async () => {
  await seed(env, 'p-ih', { itemHidden: true });
  await assertFails(getDoc(doc(guest(env), 'items', 'p-ih-i')));
});

test('a guest cannot create a post that starts hidden', async () => {
  await assertFails(createPostBatch(guest(env), 'p-h', 'guest1', { hidden: true }));
});

test('a guest cannot create a post as someone else', async () => {
  await assertFails(createPostBatch(guest(env), 'p-other', 'guest1', { authorUid: 'guest2' }, { authorUid: 'guest2' }));
});

test('a guest cannot create a post with 21 items', async () => {
  await assertFails(createPostBatch(guest(env), 'p-21', 'guest1', { itemCount: 21, photoCount: 21 }));
});

test('a guest cannot add an item with likes already set', async () => {
  await assertFails(createPostBatch(guest(env), 'p-lk', 'guest1', {}, { likeCount: 50 }));
});

test('a signed-out visitor cannot post', async () => {
  await assertFails(createPostBatch(env.unauthenticatedContext().firestore(), 'p-anon'));
});

test('nobody but an admin can post after the window closes', async () => {
  await assertFails(createPostBatch(guest(closedEnv), 'p-late'));
  await assertSucceeds(createPostBatch(admin(closedEnv), 'p-late-admin', 'admin1'));
});

test('a guest cannot hide or delete a post', async () => {
  await seed(env, 'p-g');
  await assertFails(updateDoc(doc(guest(env), 'posts', 'p-g'), { hidden: true }));
  await assertFails(deleteDoc(doc(guest(env), 'posts', 'p-g')));
});

test('the admin can hide and unhide, but an unverified admin email cannot', async () => {
  await seed(env, 'p-a');
  await assertFails(updateDoc(doc(admin(env, false), 'posts', 'p-a'), { hidden: true }));
  await assertSucceeds(updateDoc(doc(admin(env), 'posts', 'p-a'), { hidden: true }));
  await assertSucceeds(updateDoc(doc(admin(env), 'items', 'p-a-i'), { hidden: true }));
  await assertSucceeds(getDoc(doc(admin(env), 'posts', 'p-a')));
});

test('the admin cannot change anything but hidden', async () => {
  await seed(env, 'p-a2');
  await assertFails(updateDoc(doc(admin(env), 'posts', 'p-a2'), { caption: 'edited' }));
});

function like(db, itemId, uid, delta = 1) {
  const b = writeBatch(db);
  if (delta > 0) b.set(doc(db, 'likes', `${itemId}_${uid}`), { itemId, uid, createdAt: serverTimestamp() });
  else b.delete(doc(db, 'likes', `${itemId}_${uid}`));
  b.update(doc(db, 'items', itemId), { likeCount: increment(delta) });
  return b.commit();
}

test('a like plus +1 in one batch succeeds, and unliking with -1 succeeds', async () => {
  await seed(env, 'p-l');
  await assertSucceeds(like(guest(env), 'p-l-i', 'guest1'));
  await assertSucceeds(like(guest(env), 'p-l-i', 'guest1', -1));
});

test('the same phone cannot like an item twice', async () => {
  await seed(env, 'p-l2');
  await assertSucceeds(like(guest(env), 'p-l2-i', 'guest1'));
  await assertFails(like(guest(env), 'p-l2-i', 'guest1'));
});

test('likeCount cannot jump by 2 or change without a like doc', async () => {
  await seed(env, 'p-l3');
  await assertFails(updateDoc(doc(guest(env), 'items', 'p-l3-i'), { likeCount: increment(2) }));
  await assertFails(updateDoc(doc(guest(env), 'items', 'p-l3-i'), { likeCount: increment(1) }));
});

test('a guest cannot like on behalf of another phone', async () => {
  await seed(env, 'p-l4');
  const db = guest(env);
  const b = writeBatch(db);
  b.set(doc(db, 'likes', 'p-l4-i_guest2'), { itemId: 'p-l4-i', uid: 'guest2', createdAt: serverTimestamp() });
  b.update(doc(db, 'items', 'p-l4-i'), { likeCount: increment(1) });
  await assertFails(b.commit());
});

test('a phone can check whether it liked an item (own like doc, even if missing) but not others\'', async () => {
  await assertSucceeds(getDoc(doc(guest(env), 'likes', 'nope_guest1')));
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'likes', 'x_guest2'), { itemId: 'x', uid: 'guest2', createdAt: new Date() }); });
  await assertFails(getDoc(doc(guest(env), 'likes', 'x_guest2')));
});

test('rehearsal: before the window, guests can post only while settings/rehearsal.until is in the future', async () => {
  const early = await makeEnv({ window: 'closed' });
  try {
    await assertFails(createPostBatch(guest(early), 'p-reh-0'));
    await early.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'settings', 'rehearsal'), { until: new Date(Date.now() + 3600e3) }); });
    await assertSucceeds(createPostBatch(guest(early), 'p-reh-1'));
    await early.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'settings', 'rehearsal'), { until: new Date(Date.now() - 1000) }); });
    await assertFails(createPostBatch(guest(early), 'p-reh-2'));
  } finally { await early.cleanup(); }
});

test('only the admin can turn the rehearsal switch on; anyone can read it', async () => {
  await assertFails(setDoc(doc(guest(env), 'settings', 'rehearsal'), { until: new Date(Date.now() + 1e6) }));
  await assertSucceeds(setDoc(doc(admin(env), 'settings', 'rehearsal'), { until: new Date(Date.now() + 1e6) }));
  await assertSucceeds(getDoc(doc(guest(env), 'settings', 'rehearsal')));
});

test('an item\'s "Open original" link must be a Google Drive file link (no javascript: or phishing links)', async () => {
  await assertFails(createPostBatch(guest(env), 'p-js', 'guest1', {}, { originalUrl: 'javascript:alert(1)' }));
  await assertFails(createPostBatch(guest(env), 'p-ph', 'guest1', {}, { originalUrl: 'https://evil.example/login' }));
  await assertFails(createPostBatch(guest(env), 'p-ph2', 'guest1', {}, { originalUrl: 'https://drive.google.com.evil.example/file/d/abcdefghijkl/view' }));
  await assertFails(createPostBatch(guest(env), 'p-id', 'guest1', {}, { driveFileId: '../../x"><script>' }));
  await assertSucceeds(createPostBatch(guest(env), 'p-okurl'));
});

test('album hidden: guests can neither see posts nor post, even inside the window; the admin still can', async () => {
  const e = await makeEnv({ window: 'open' });
  try {
    await seed(e, 'p-vis');
    await e.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'settings', 'rehearsal'), { until: new Date(0), hidden: true }); });
    await assertFails(getDoc(doc(guest(e), 'posts', 'p-vis')));
    await assertFails(getDocs(query(collection(guest(e), 'posts'), where('hidden', '==', false))));
    await assertFails(getDocs(query(collection(guest(e), 'items'), where('hidden', '==', false))));
    await assertFails(createPostBatch(guest(e), 'p-hid-1'));
    await assertSucceeds(getDoc(doc(admin(e), 'posts', 'p-vis')));
    await e.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'settings', 'rehearsal'), { until: new Date(0), hidden: false }); });
    await assertSucceeds(getDoc(doc(guest(e), 'posts', 'p-vis')));
    await assertSucceeds(createPostBatch(guest(e), 'p-hid-2'));
  } finally { await e.cleanup(); }
});
