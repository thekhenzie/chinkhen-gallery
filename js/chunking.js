// Resumable-upload chunk math for Google Drive (chunks must be multiples of 256 KiB).
export const CHUNK_SIZE = 8 * 1024 * 1024;

/** Next byte range to send, starting at `offset`. `end` is exclusive. */
export function nextChunk(offset, total) {
  return { start: offset, end: Math.min(offset + CHUNK_SIZE, total) };
}

/** Next offset to send, from the Range header of a 308 response ("bytes=0-N"). */
export function parseRangeHeader(h) {
  const m = /bytes=0-(\d+)/.exec(h || '');
  return m ? Number(m[1]) + 1 : 0;
}
