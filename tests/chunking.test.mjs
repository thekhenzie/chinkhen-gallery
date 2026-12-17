import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHUNK_SIZE, nextChunk, parseRangeHeader } from '../js/chunking.js';

test('chunk size is 8 MiB, a multiple of 256 KiB as Drive requires', () => {
  assert.equal(CHUNK_SIZE, 8 * 1024 * 1024);
  assert.equal(CHUNK_SIZE % (256 * 1024), 0);
});

test('first chunk of a 20 MB file is 0..8388608', () => {
  assert.deepEqual(nextChunk(0, 20_000_000), { start: 0, end: 8388608 });
});

test('last chunk ends exactly at total', () => {
  assert.deepEqual(nextChunk(16777216, 20_000_000), { start: 16777216, end: 20_000_000 });
});

test('Range header bytes=0-8388607 means resume at 8388608', () => {
  assert.equal(parseRangeHeader('bytes=0-8388607'), 8388608);
});

test('no Range header means nothing stored yet, resume at 0', () => {
  assert.equal(parseRangeHeader(null), 0);
});
