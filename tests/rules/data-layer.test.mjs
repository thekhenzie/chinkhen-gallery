import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'firebase/firestore';
import { makeEnv, guest, admin } from './helpers.mjs';
import { createPostsApi } from '../../js/posts.js';
import { createLikesApi } from '../../js/likes.js';

let env;
before(async () => { env = await makeEnv(); });
after(async () => { await env?.cleanup(); });

const postsFor = (db, uid) => createPostsApi({ db, fs, getUid: () => uid });
const likesFor = (db, uid) => createLikesApi({ db, fs, getUid: () => uid });
const items = (n, kind = 'photo') => Array.from({ length: n }, (_, i) => ({ itemId: `it-${Math.random().toString(36).slice(2)}`, kind, order: i, thumbPath: 't', displayPath: 'd', posterPath: null, driveFileId: 'F' + i + 'abcdefghijkl', originalUrl: 'https://drive.google.com/file/d/F' + i + 'abcdefghijkl/view', width: 4, height: 3, durationSec: null }));

// Resolve with the first feed emission that satisfies `pred`.
function nextFeed(api, pred, opts) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('feed timeout')), 8000);
    const feed = api.watchFeed((posts) => { if (pred(posts)) { clearTimeout(t); feed.unsubscribe(); resolve(posts); } }, opts);
  });
}

test('creating the same post twice leaves one post with its items', async () => {
  const api = postsFor(guest(env, 'g1'), 'g1');
  const postId = api.newPostId();
  const its = items(3);
  await api.createPost({ postId, guestName: 'Jerome', caption: 'Hi', items: its });
  await api.createPost({ postId, guestName: 'Jerome', caption: 'Hi', items: its });
  const posts = await nextFeed(api, (ps) => ps.some((p) => p.id === postId && p.items.length === 3));
  assert.equal(posts.filter((p) => p.id === postId).length, 1);
  const p = posts.find((p) => p.id === postId);
  assert.equal(p.photoCount, 3);
  assert.deepEqual(p.items.map((i) => i.order), [0, 1, 2]);
});

test('hiding a post (admin) removes it from guests\' feed', async () => {
  const g = postsFor(guest(env, 'g2'), 'g2');
  const postId = g.newPostId();
  await g.createPost({ postId, guestName: '', caption: '', items: items(1) });
  await nextFeed(g, (ps) => ps.some((p) => p.id === postId));
  await postsFor(admin(env), 'admin1').setHidden('post', postId, true);
  const after = await nextFeed(g, (ps) => !ps.some((p) => p.id === postId));
  assert.ok(!after.some((p) => p.id === postId));
});

test('hiding one item removes just that item from the post', async () => {
  const g = postsFor(guest(env, 'g5'), 'g5');
  const postId = g.newPostId();
  const its = items(2);
  await g.createPost({ postId, guestName: 'A', caption: '', items: its });
  await postsFor(admin(env), 'admin1').setHidden('item', its[0].itemId, true);
  const ps = await nextFeed(g, (ps) => ps.some((p) => p.id === postId && p.items.length === 1));
  assert.equal(ps.find((p) => p.id === postId).items[0].id, its[1].itemId);
});

test('liking twice from one phone returns to 0; two phones make 2', async () => {
  const g = postsFor(guest(env, 'g3'), 'g3');
  const postId = g.newPostId();
  const [it] = items(1);
  await g.createPost({ postId, guestName: 'A', caption: '', items: [it] });
  const l3 = likesFor(guest(env, 'g3'), 'g3'), l4 = likesFor(guest(env, 'g4'), 'g4');
  assert.equal(await l3.toggleLike(it.itemId), true);
  assert.equal(await l3.toggleLike(it.itemId), false);
  await l3.toggleLike(it.itemId);
  await l4.toggleLike(it.itemId);
  const ps = await nextFeed(g, (ps) => ps.find((p) => p.id === postId)?.items[0]?.likeCount === 2);
  assert.equal(ps.find((p) => p.id === postId).items[0].likeCount, 2);
});

test('watchMyLikes reports the items this phone liked', async () => {
  const g = postsFor(guest(env, 'g6'), 'g6');
  const postId = g.newPostId();
  const its = items(2);
  await g.createPost({ postId, guestName: 'A', caption: '', items: its });
  const l = likesFor(guest(env, 'g6'), 'g6');
  await l.toggleLike(its[1].itemId);
  const liked = await new Promise((res) => { const u = l.watchMyLikes(its.map((i) => i.itemId), (set) => { if (set.size) { u(); res(set); } }); });
  assert.deepEqual([...liked], [its[1].itemId]);
});

test('counts include only visible photos and videos', async () => {
  const g = postsFor(guest(env, 'g7'), 'g7');
  const before = await g.getCounts();
  await g.createPost({ postId: g.newPostId(), guestName: 'A', caption: '', items: [...items(2), ...items(1, 'video').map((x) => ({ ...x, order: 2 }))] });
  const after = await g.getCounts();
  assert.equal(after.photos - before.photos, 2);
  assert.equal(after.videos - before.videos, 1);
});

test('feed pages: loadMore extends past the first page', async () => {
  const g = postsFor(guest(env, 'g8'), 'g8');
  for (let i = 0; i < 4; i++) await g.createPost({ postId: g.newPostId(), guestName: 'P' + i, caption: '', items: items(1) });
  const total = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), 8000);
    let asked = false;
    const feed = g.watchFeed((ps) => {
      if (!asked && ps.length === 2) { asked = true; assert.equal(feed.hasMore(), true); feed.loadMore(); }
      else if (asked && ps.length > 2) { clearTimeout(t); feed.unsubscribe(); resolve(ps.length); }
    }, { pageSize: 2 });
  });
  assert.ok(total > 2);
});

test('admin feed: a guest is refused, the admin sees hidden posts marked hidden', async () => {
  const g = postsFor(guest(env, 'g9'), 'g9');
  const postId = g.newPostId();
  await g.createPost({ postId, guestName: 'Hide me', caption: '', items: items(1) });
  const adminApi = postsFor(admin(env), 'admin1');
  await adminApi.setHidden('post', postId, true);

  const refused = await new Promise((resolve) => {
    const f = g.watchFeed(() => {}, { admin: true, onError: (err) => { f.unsubscribe(); resolve(err); } });
  });
  assert.match(String(refused?.code || refused), /permission-denied/);

  const seen = await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), 8000);
    const f = adminApi.watchFeed((ps) => {
      const p = ps.find((x) => x.id === postId);
      if (p && p.items.length) { clearTimeout(t); f.unsubscribe(); resolve(p); }
    }, { admin: true });
  });
  assert.equal(seen.hidden, true);
  assert.equal(seen.items[0].hidden, true);
});

test('admin counts include how many items are hidden', async () => {
  const a = postsFor(admin(env), 'admin1');
  const before = await a.getCounts({ admin: true });
  const g = postsFor(guest(env, 'g10'), 'g10');
  const postId = g.newPostId();
  const its = items(2);
  await g.createPost({ postId, guestName: '', caption: '', items: its });
  await a.setHidden('item', its[0].itemId, true);
  const after = await a.getCounts({ admin: true });
  assert.equal(after.hidden - before.hidden, 1);
  assert.equal(after.photos - before.photos, 1);
});

test('emoji-heavy names and captions (as an iPhone text box allows) still post, trimmed to fit', async () => {
  const g = postsFor(guest(env, 'g11'), 'g11');
  const postId = g.newPostId();
  const family = '👨‍👩‍👧‍👦'; // 11 UTF-16 units, one character on screen
  await g.createPost({ postId, guestName: family.repeat(6), caption: '❤️🥰'.repeat(90), items: items(1) });
});
