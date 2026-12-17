import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createUploadQueue } from '../js/upload-queue.js';

const files = (n, size = 100) => Array.from({ length: n }, (_, i) => ({ id: 'f' + i, size }));

test('with concurrency 2, at most 2 files upload at once', () => {
  const q = createUploadQueue(files(4), { concurrency: 2 });
  assert.equal(q.next(), 'f0');
  assert.equal(q.next(), 'f1');
  assert.equal(q.next(), null);
  q.done('f0', {});
  assert.equal(q.next(), 'f2');
});

test('a failed file is retried until its 3rd failure, then left failed', () => {
  const q = createUploadQueue(files(1), { concurrency: 2, maxAttempts: 3 });
  for (let i = 0; i < 3; i++) { assert.equal(q.next(), 'f0'); q.fail('f0', new Error('x')); }
  assert.equal(q.next(), null);
  assert.equal(q.snapshot().items[0].status, 'failed');
  assert.equal(q.snapshot().items[0].attempts, 3);
});

test('retry() gives a failed file a fresh set of attempts', () => {
  const q = createUploadQueue(files(1), { maxAttempts: 1 });
  q.next(); q.fail('f0', new Error('x'));
  q.retry('f0');
  assert.equal(q.next(), 'f0');
});

test('skipping a failed file while the rest are done lets the guest post', () => {
  const q = createUploadQueue(files(3), { concurrency: 3, maxAttempts: 1 });
  q.next(); q.next(); q.next();
  q.done('f0', {}); q.done('f1', {}); q.fail('f2', new Error('x'));
  assert.equal(q.snapshot().canPost, false);
  q.skip('f2');
  const s = q.snapshot();
  assert.equal(s.canPost, true);
  assert.equal(s.finished, true);
});

test('if every file is skipped there is nothing to post', () => {
  const q = createUploadQueue(files(2), { maxAttempts: 1 });
  q.next(); q.next(); q.fail('f0', new Error()); q.fail('f1', new Error());
  q.skip('f0'); q.skip('f1');
  assert.equal(q.snapshot().canPost, false);
});

test('progress adds up each file\'s latest bytes sent', () => {
  const q = createUploadQueue(files(2, 1000));
  q.next(); q.next();
  q.progress('f0', 300); q.progress('f0', 500); q.progress('f1', 200);
  const s = q.snapshot();
  assert.equal(s.sentBytes, 700);
  assert.equal(s.totalBytes, 2000);
});

test('done twice on the same file does not double count', () => {
  const q = createUploadQueue(files(2, 1000));
  q.next(); q.done('f0', { a: 1 }); q.done('f0', { a: 1 });
  const s = q.snapshot();
  assert.equal(s.sentBytes, 1000);
  assert.equal(s.items.filter((i) => i.status === 'done').length, 1);
});

test('results of done files come back in the original order', () => {
  const q = createUploadQueue(files(3), { concurrency: 3 });
  q.next(); q.next(); q.next();
  q.done('f2', 'c'); q.done('f0', 'a'); q.done('f1', 'b');
  assert.deepEqual(q.results(), ['a', 'b', 'c']);
});
