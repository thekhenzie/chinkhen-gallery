// Pure bookkeeping for one post's uploads: which file goes next, retries, skips, progress.
// No network here; js/upload-flow.js drives it.
export function createUploadQueue(files, { concurrency = 2, maxAttempts = 3 } = {}) {
  const items = files.map((f) => ({ id: f.id, size: f.size, status: 'waiting', attempts: 0, sent: 0, result: undefined, error: null }));
  const byId = new Map(items.map((i) => [i.id, i]));
  const get = (id) => { const it = byId.get(id); if (!it) throw new Error(`unknown file ${id}`); return it; };

  return {
    next() {
      if (items.filter((i) => i.status === 'uploading').length >= concurrency) return null;
      const it = items.find((i) => i.status === 'waiting');
      if (!it) return null;
      it.status = 'uploading';
      it.attempts++;
      return it.id;
    },
    progress(id, sent) { const it = get(id); if (it.status === 'uploading') it.sent = Math.min(sent, it.size); },
    done(id, result) {
      const it = get(id);
      if (it.status === 'done') return;
      Object.assign(it, { status: 'done', sent: it.size, result, error: null });
    },
    fail(id, error) {
      const it = get(id);
      if (it.status !== 'uploading') return;
      it.error = error;
      it.status = it.attempts >= maxAttempts ? 'failed' : 'waiting';
    },
    retry(id) { const it = get(id); if (it.status === 'failed') Object.assign(it, { status: 'waiting', attempts: 0, error: null }); },
    skip(id) { const it = get(id); if (it.status === 'failed' || it.status === 'waiting') it.status = 'skipped'; },
    results() { return items.filter((i) => i.status === 'done').map((i) => i.result); },
    snapshot() {
      const doneCount = items.filter((i) => i.status === 'done').length;
      const finished = items.every((i) => i.status === 'done' || i.status === 'skipped');
      return {
        items: items.map(({ id, status, attempts, sent, size, error }) => ({ id, status, attempts, sent, size, error: error?.message || null })),
        sentBytes: items.reduce((s, i) => s + (i.status === 'skipped' ? 0 : i.sent), 0),
        totalBytes: items.reduce((s, i) => s + (i.status === 'skipped' ? 0 : i.size), 0),
        canPost: finished && doneCount > 0,
        finished,
      };
    },
  };
}
