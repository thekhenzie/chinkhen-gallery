// How a post's photos are arranged in the feed: at most 4 tiles, "+N" on the last.
const SPANS = { 1: ['full'], 2: ['half', 'half'], 3: ['tall', 'half', 'half'] };

export function mosaicLayout(n) {
  const shown = Math.min(n, 4);
  const spans = SPANS[shown] || ['half', 'half', 'half', 'half'];
  return { tiles: spans.map((span, index) => ({ index, span })), extra: Math.max(0, n - 4) };
}
