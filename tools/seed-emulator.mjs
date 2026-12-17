// Fills the local Firebase emulators with sample posts for trying the page.
// Usage: npm run dev (starts emulators), then: node tools/seed-emulator.mjs [path-to-photos]
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';

const dir = process.argv[2] || '.superpowers/seed';
const photos = readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f)).sort();
const env = await initializeTestEnvironment({
  projectId: 'demo-chinkhen-gallery',
  firestore: { host: '127.0.0.1', port: 8081, rules: readFileSync('firestore.rules', 'utf8') },
  storage: { host: '127.0.0.1', port: 9199, rules: readFileSync('storage.rules', 'utf8') },
});
await env.clearFirestore();

const guests = [
  ['Tita Marites', 'Ang ganda ng bride!', 4], ['Jerome (best man)', 'Finally! Congrats bro 🥂', 2], ['', '', 1],
  ['Melanie', 'Best reception ever', 6], ['Arvin Kyle', '', 3], ['Kris Madel', 'Dancing all night with you two', 1],
  ['Ninang Lalaine', 'God bless your marriage, Khen & Tine', 2], ['Queen', '', 5],
];
const now = Date.now();
let p = 0;
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore(), st = ctx.storage();
  await setDoc(doc(db, 'settings', 'rehearsal'), { until: Timestamp.fromMillis(now + 2 * 86400e3) });
  for (const [gi, [name, caption, n]] of guests.entries()) {
    const postId = `seed-post-${gi}`;
    const created = Timestamp.fromMillis(now - (guests.length - gi) * 23 * 60e3);
    let photosN = 0, videosN = 0;
    for (let k = 0; k < n; k++) {
      const file = photos[p++ % photos.length];
      const bytes = readFileSync(join(dir, file));
      const isVideo = gi === 4 && k === 0;
      const itemId = `${postId}-i${k}`;
      const base = `previews/seed/${postId}/${itemId}`;
      const meta = { contentType: 'image/jpeg' };
      if (isVideo) await uploadBytes(ref(st, `${base}-poster.jpg`), bytes, meta);
      else { await uploadBytes(ref(st, `${base}-thumb.jpg`), bytes, meta); await uploadBytes(ref(st, `${base}-display.jpg`), bytes, meta); }
      isVideo ? videosN++ : photosN++;
      await setDoc(doc(db, 'items', itemId), {
        postId, authorUid: 'seed', kind: isVideo ? 'video' : 'photo', order: k,
        thumbPath: isVideo ? null : `${base}-thumb.jpg`, displayPath: isVideo ? null : `${base}-display.jpg`, posterPath: isVideo ? `${base}-poster.jpg` : null,
        driveFileId: 'seed-file-id', originalUrl: 'https://drive.google.com/file/d/seed-file-id/view', width: 800, height: 1000, durationSec: isVideo ? 42 : null,
        likeCount: (gi * 7 + k * 3) % 23, hidden: false, createdAt: created,
      });
    }
    await setDoc(doc(db, 'posts', postId), { guestName: name, caption, authorUid: 'seed', itemCount: n, photoCount: photosN, videoCount: videosN, hidden: false, createdAt: created });
  }
});
await env.cleanup();
console.log(`seeded ${guests.length} posts from ${photos.length} photos`);
