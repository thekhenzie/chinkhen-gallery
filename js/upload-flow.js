// Runs one guest post: for each file make previews, upload them, upload the original
// (Drive), then create the post once everything is in. Built from injected pieces so it
// can be tested without a network; js/ui wires in the real ones.
import { createUploadQueue } from './upload-queue.js';

const POST_ATTEMPTS = 6;

export function createPostUploader(deps) {
  const { newPostId, newItemId, getUid, makeImagePreviews, makeVideoPoster, uploadPreview, uploadOriginal, createPost } = deps;
  const sleep = deps.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));

  function start({ files, guestName, caption, concurrency = 2 }) {
    const postId = newPostId();
    const entries = files.map((file, order) => ({ id: newItemId(), file, order, previews: null }));
    const byId = new Map(entries.map((e) => [e.id, e]));
    const queue = createUploadQueue(entries.map((e) => ({ id: e.id, size: e.file.size })), { concurrency, maxAttempts: 3 });
    const listeners = new Set();
    let phase = 'uploading', posting = false, cancelled = false;
    let resolveDone;
    const done = new Promise((res) => { resolveDone = res; });

    const state = () => ({ ...queue.snapshot(), phase, postId });
    const emit = () => { const s = state(); listeners.forEach((l) => l(s)); };

    const previewPath = (itemId, variant) => `previews/${getUid()}/${postId}/${itemId}-${variant}.jpg`;

    async function makePreviews(e) {
      if (e.previews) return e.previews;
      const isVideo = (e.file.type || '').startsWith('video/');
      const p = { thumbPath: null, displayPath: null, posterPath: null, width: null, height: null, durationSec: null, kind: isVideo ? 'video' : 'photo' };
      if (isVideo) {
        const v = await makeVideoPoster(e.file).catch(() => ({}));
        Object.assign(p, { width: v.width ?? null, height: v.height ?? null, durationSec: v.durationSec ?? null });
        if (v.poster) p.posterPath = await uploadPreview(v.poster, previewPath(e.id, 'poster'));
      } else {
        let made = null;
        try { made = await makeImagePreviews(e.file); } catch { /* e.g. HEIC on Android Chrome: original still uploads */ }
        if (made) {
          p.thumbPath = await uploadPreview(made.thumb, previewPath(e.id, 'thumb'));
          p.displayPath = await uploadPreview(made.display, previewPath(e.id, 'display'));
          Object.assign(p, { width: made.width, height: made.height });
        }
      }
      e.previews = p;
      return p;
    }

    async function work(id) {
      const e = byId.get(id);
      try {
        const p = await makePreviews(e);
        const original = await uploadOriginal(e.file, {
          guestName, takenAt: new Date(),
          resume: (e.resume ||= {}), // the same Drive session on every retry of this file
          onProgress: (sent) => { queue.progress(id, sent); emit(); },
        });
        queue.done(id, {
          itemId: e.id, kind: p.kind, order: e.order,
          thumbPath: p.thumbPath, displayPath: p.displayPath, posterPath: p.posterPath,
          driveFileId: original.fileId, originalUrl: original.url,
          width: p.width, height: p.height, durationSec: p.durationSec,
        });
      } catch (err) {
        queue.fail(id, err);
        const it = queue.snapshot().items.find((i) => i.id === id);
        if (it.status === 'waiting') await sleep(2000 * it.attempts);
      }
      emit();
      pump();
    }

    function pump() {
      if (cancelled) return;
      let id;
      while ((id = queue.next())) work(id);
      settle();
    }

    function settle() {
      const s = queue.snapshot();
      if (s.items.some((i) => i.status === 'uploading' || i.status === 'waiting')) { phase = 'uploading'; return; }
      if (s.items.some((i) => i.status === 'failed')) { phase = 'needs-attention'; emit(); return; }
      if (s.canPost) post();
      else { phase = 'nothing'; emit(); resolveDone({ postId, posted: 0, skipped: s.items.length }); }
    }

    async function post() {
      if (posting) return; // double taps / repeated settles never create two posts
      posting = true;
      phase = 'posting';
      emit();
      const items = queue.results().sort((a, b) => a.order - b.order);
      for (let attempt = 1; attempt <= POST_ATTEMPTS; attempt++) {
        try {
          await createPost({ postId, guestName, caption, items }); // same postId every time
          phase = 'posted';
          emit();
          const skipped = queue.snapshot().items.filter((i) => i.status === 'skipped').length;
          resolveDone({ postId, posted: items.length, skipped, photos: items.filter((i) => i.kind === 'photo').length, videos: items.filter((i) => i.kind === 'video').length });
          return;
        } catch (err) {
          if (attempt === POST_ATTEMPTS) { phase = 'error'; posting = false; emit(); return; } // guest can retryPost()
          await sleep(1500 * attempt);
        }
      }
    }

    queueMicrotask(pump);
    return {
      done,
      state,
      onState(cb) { listeners.add(cb); return () => listeners.delete(cb); },
      retry(id) { queue.retry(id); phase = 'uploading'; emit(); pump(); },
      skip(id) { queue.skip(id); emit(); pump(); },
      skipFailed() { queue.snapshot().items.filter((i) => i.status === 'failed').forEach((i) => queue.skip(i.id)); emit(); pump(); },
      retryPost() { if (phase === 'error') post(); },
      cancel() { cancelled = true; },
    };
  }

  return { start };
}
