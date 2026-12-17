// Remembers, on this phone, which posts it shared: for "(You)" beside the name and the
// "You've shared…" line. Kept in localStorage; a post is also "mine" if this phone's
// anonymous sign-in made it (that survives even if the list was cleared).
const KEY = 'kt-gallery-my-posts';

export function createMyPosts(storage = globalThis.localStorage) {
  let list = [];
  try { list = JSON.parse(storage.getItem(KEY) || '[]'); if (!Array.isArray(list)) list = []; } catch { list = []; }
  const ids = () => new Set(list.map((p) => p.id));
  return {
    remember({ id, photos = 0, videos = 0 }) {
      if (ids().has(id)) return;
      list.push({ id, photos, videos, at: Date.now() });
      try { storage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode or full: keep it for this visit */ }
    },
    isMine(post, uid) { return ids().has(post.id) || (!!uid && post.authorUid === uid); },
    totals() {
      return list.reduce((t, p) => ({ posts: t.posts + 1, photos: t.photos + p.photos, videos: t.videos + p.videos }), { posts: 0, photos: 0, videos: 0 });
    },
  };
}
