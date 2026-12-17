import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPostUploader } from '../js/upload-flow.js';

const photo = (name, size = 1000) => ({ name, size, type: 'image/jpeg' });
const video = (name, size = 5000) => ({ name, size, type: 'video/quicktime' });

function fakes({ failOriginal = {} } = {}) {
  const calls = { previews: [], originals: [], posts: [] };
  let n = 0;
  return {
    calls,
    deps: {
      newPostId: () => 'POST1',
      newItemId: () => 'item' + ++n,
      getUid: () => 'uid1',
      sleep: async () => {},
      makeImagePreviews: async () => ({ thumb: 't', display: 'd', width: 4, height: 3 }),
      makeVideoPoster: async () => ({ poster: 'p', durationSec: 12.5, width: 16, height: 9 }),
      uploadPreview: async (blob, path) => { calls.previews.push(path); return path; },
      uploadOriginal: async (file, { onProgress }) => {
        calls.originals.push(file.name);
        if (failOriginal[file.name]?.count > 0) { failOriginal[file.name].count--; throw new Error('net'); }
        onProgress?.(file.size, file.size);
        return { provider: 'drive', fileId: 'D-' + file.name, url: 'https://drive/' + file.name };
      },
      createPost: async (p) => { calls.posts.push(p); },
    },
  };
}

const waitFor = (ctl, pred) => new Promise((resolve) => { const check = (s) => pred(s) && resolve(s); ctl.onState(check); check(ctl.state()); });

test('uploads previews and originals, then creates exactly one post with ordered items', async () => {
  const { deps, calls } = fakes();
  const ctl = createPostUploader(deps).start({ files: [photo('a.jpg'), video('b.mov')], guestName: 'Jerome', caption: 'Hi' });
  const res = await ctl.done;
  assert.deepEqual(res, { postId: 'POST1', posted: 2, skipped: 0, photos: 1, videos: 1 });
  assert.equal(calls.posts.length, 1);
  const p = calls.posts[0];
  assert.equal(p.postId, 'POST1');
  assert.deepEqual(p.items.map((i) => [i.kind, i.order]), [['photo', 0], ['video', 1]]);
  assert.equal(p.items[0].thumbPath, `previews/uid1/POST1/${p.items[0].itemId}-thumb.jpg`);
  assert.equal(p.items[0].displayPath, `previews/uid1/POST1/${p.items[0].itemId}-display.jpg`);
  assert.equal(p.items[1].posterPath, `previews/uid1/POST1/${p.items[1].itemId}-poster.jpg`);
  assert.equal(p.items[1].durationSec, 12.5);
  assert.equal(p.items[1].driveFileId, 'D-b.mov');
  assert.equal(p.items[0].originalUrl, 'https://drive/a.jpg');
});

test('a file that fails is retried automatically and the post still goes through', async () => {
  const { deps, calls } = fakes({ failOriginal: { 'a.jpg': { count: 2 } } });
  const res = await createPostUploader(deps).start({ files: [photo('a.jpg')], guestName: '', caption: '' }).done;
  assert.equal(res.posted, 1);
  assert.equal(calls.originals.filter((n) => n === 'a.jpg').length, 3);
});

test('after 3 failures the guest can skip that file and post the rest', async () => {
  const { deps, calls } = fakes({ failOriginal: { 'bad.jpg': { count: 99 } } });
  const ctl = createPostUploader(deps).start({ files: [photo('ok.jpg'), photo('bad.jpg')], guestName: '', caption: '' });
  const s = await waitFor(ctl, (s) => s.items.some((i) => i.status === 'failed'));
  assert.equal(calls.posts.length, 0, 'does not post while a file is failing');
  ctl.skip(s.items.find((i) => i.status === 'failed').id);
  const res = await ctl.done;
  assert.deepEqual([res.posted, res.skipped], [1, 1]);
  assert.equal(calls.posts.length, 1);
  assert.equal(calls.posts[0].items.length, 1);
});

test('retry() after a failure uploads the file again and then posts', async () => {
  const { deps, calls } = fakes({ failOriginal: { 'a.jpg': { count: 3 } } });
  const ctl = createPostUploader(deps).start({ files: [photo('a.jpg')], guestName: '', caption: '' });
  const s = await waitFor(ctl, (s) => s.items[0].status === 'failed');
  ctl.retry(s.items[0].id);
  assert.equal((await ctl.done).posted, 1);
  assert.equal(calls.posts.length, 1);
});

test('a photo whose preview cannot be made still uploads its original', async () => {
  const { deps, calls } = fakes();
  deps.makeImagePreviews = async () => { throw new Error('cannot decode'); };
  await createPostUploader(deps).start({ files: [photo('x.heic')], guestName: '', caption: '' }).done;
  assert.equal(calls.posts[0].items[0].thumbPath, null);
  assert.equal(calls.posts[0].items[0].driveFileId, 'D-x.heic');
});

test('if creating the post fails it is retried with the same post id (never two posts)', async () => {
  const { deps, calls } = fakes();
  let fails = 1;
  const real = deps.createPost;
  deps.createPost = async (p) => { if (fails-- > 0) { calls.posts.push({ failed: p.postId }); throw new Error('offline'); } return real(p); };
  deps.sleep = async () => {};
  await createPostUploader(deps).start({ files: [photo('a.jpg')], guestName: '', caption: '' }).done;
  assert.deepEqual(calls.posts.map((p) => p.postId || p.failed), ['POST1', 'POST1']);
});

test('progress reports original bytes sent out of total', async () => {
  const { deps } = fakes();
  const ctl = createPostUploader(deps).start({ files: [photo('a.jpg', 100), photo('b.jpg', 300)], guestName: '', caption: '' });
  await ctl.done;
  const s = ctl.state();
  assert.deepEqual([s.sentBytes, s.totalBytes, s.phase], [400, 400, 'posted']);
});

test('if saving the post keeps failing, the guest can try again without re-uploading', async () => {
  const { deps, calls } = fakes();
  let down = true;
  const real = deps.createPost;
  deps.createPost = async (p) => { if (down) throw new Error('offline'); return real(p); };
  const ctl = createPostUploader(deps).start({ files: [photo('a.jpg')], guestName: '', caption: '' });
  await waitFor(ctl, (s) => s.phase === 'error');
  const uploads = calls.originals.length;
  down = false;
  ctl.retryPost();
  assert.equal((await ctl.done).posted, 1);
  assert.equal(calls.originals.length, uploads, 'no re-upload');
  assert.equal(calls.posts.length, 1);
});

test('each retry of a file hands the uploader the same resume record, so Drive continues where it stopped', async () => {
  const { deps } = fakes();
  const seen = [];
  let fails = 2;
  deps.uploadOriginal = async (file, { resume }) => {
    seen.push(resume);
    if (fails-- > 0) { resume.sessionUrl = 'S1'; throw new Error('net'); }
    return { provider: 'drive', fileId: 'D1', url: 'u' };
  };
  await createPostUploader(deps).start({ files: [photo('a.jpg')], guestName: '', caption: '' }).done;
  assert.equal(seen.length, 3);
  assert.ok(seen[0] && seen.every((r) => r === seen[0]));
  assert.equal(seen[2].sessionUrl, 'S1');
});
