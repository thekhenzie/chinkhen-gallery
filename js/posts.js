// Posts and items in Firestore. Built as a factory so tests can pass the Node SDK and the
// page can pass the CDN SDK: createPostsApi({ db, fs, getUid }), where fs is the
// firebase/firestore module.
import { LIMITS } from './config.js';
import { fitText } from './validate.js';
const IN_LIMIT = 30; // Firestore 'in' filter limit

const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

export function createPostsApi({ db, fs, getUid }) {
  const { collection, doc, writeBatch, getDoc, getDocs, onSnapshot, query, where, orderBy, limit, serverTimestamp, getCountFromServer } = fs;
  const postsCol = collection(db, 'posts');
  const itemsCol = collection(db, 'items');

  function newPostId() { return doc(postsCol).id; }

  // Writes the post and all its items in one batch. Safe to call twice with the same
  // postId (double tap, retry after a dropped connection): the second call is a no-op.
  async function createPost({ postId, guestName, caption, items }) {
    const uid = getUid();
    const photoCount = items.filter((i) => i.kind === 'photo').length;
    const b = writeBatch(db);
    b.set(doc(postsCol, postId), {
      guestName: fitText(guestName, LIMITS.maxName), caption: fitText(caption, LIMITS.maxCaption), authorUid: uid,
      itemCount: items.length, photoCount, videoCount: items.length - photoCount,
      hidden: false, createdAt: serverTimestamp(),
    });
    for (const it of items) {
      const { itemId, ...rest } = it;
      b.set(doc(itemsCol, itemId), { ...rest, postId, authorUid: uid, likeCount: 0, hidden: false, createdAt: serverTimestamp() });
    }
    try {
      await b.commit();
    } catch (err) {
      const existing = await getDoc(doc(postsCol, postId)).catch(() => null);
      if (existing?.exists() && existing.data().authorUid === uid) return; // already posted
      throw err;
    }
  }

  const toObj = (snap) => ({ id: snap.id, ...snap.data({ serverTimestamps: 'estimate' }) });

  /** Live feed. onChange(posts) where each post has .items (visible, ordered).
   *  { admin: true } includes hidden posts and items (admin page only). */
  function watchFeed(onChange, { pageSize = 20, admin = false, onError = (e) => console.error(e) } = {}) {
    let size = pageSize, posts = [], itemsByPost = new Map(), lastFull = false;
    let unPosts = () => {}, unItems = [];
    let stopped = false;

    const emit = () => {
      if (stopped) return;
      onChange(posts.map((p) => ({ ...p, items: (itemsByPost.get(p.id) || []).slice().sort((a, b) => a.order - b.order) })));
    };

    const watchItems = (ids) => {
      unItems.forEach((u) => u());
      unItems = [];
      const fresh = new Map(ids.map((id) => [id, itemsByPost.get(id) || []]));
      itemsByPost = fresh;
      for (const ids10 of chunk(ids, IN_LIMIT)) {
        const q = admin ? query(itemsCol, where('postId', 'in', ids10)) : query(itemsCol, where('postId', 'in', ids10), where('hidden', '==', false));
        unItems.push(onSnapshot(q, (snap) => {
          for (const id of ids10) itemsByPost.set(id, []);
          snap.forEach((d) => { const it = toObj(d); itemsByPost.get(it.postId)?.push(it); });
          emit();
        }, onError));
      }
    };

    const subscribe = () => {
      unPosts();
      const base = admin ? [orderBy('createdAt', 'desc')] : [where('hidden', '==', false), orderBy('createdAt', 'desc')];
      unPosts = onSnapshot(query(postsCol, ...base, limit(size)), (snap) => {
        posts = snap.docs.map(toObj);
        lastFull = snap.size >= size;
        const ids = posts.map((p) => p.id);
        const same = ids.length === itemsByPost.size && ids.every((id) => itemsByPost.has(id));
        if (!same) watchItems(ids);
        emit();
      }, onError);
    };
    subscribe();

    return {
      loadMore() { size += pageSize; subscribe(); },
      hasMore: () => lastFull,
      unsubscribe() { stopped = true; unPosts(); unItems.forEach((u) => u()); },
    };
  }

  /** Visible photos and videos. With { admin: true } also how many items are hidden. */
  async function getCounts({ admin = false } = {}) {
    const n = async (...filters) => (await getCountFromServer(query(itemsCol, ...filters))).data().count;
    const [photos, videos, hidden] = await Promise.all([
      n(where('hidden', '==', false), where('kind', '==', 'photo')),
      n(where('hidden', '==', false), where('kind', '==', 'video')),
      admin ? n(where('hidden', '==', true)) : 0,
    ]);
    return { photos, videos, hidden };
  }

  // Admin only. Hiding a post also hides its items so they drop out of counts too.
  async function setHidden(kind, id, hidden) {
    const b = writeBatch(db);
    if (kind === 'post') {
      b.update(doc(postsCol, id), { hidden });
      const its = await getDocs(query(itemsCol, where('postId', '==', id)));
      its.forEach((d) => b.update(d.ref, { hidden }));
    } else {
      b.update(doc(itemsCol, id), { hidden });
    }
    await b.commit();
  }

  return { newPostId, createPost, watchFeed, getCounts, setHidden };
}
