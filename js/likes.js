// One like per phone per item: likes/<itemId>_<uid>, with the item's likeCount moved by ±1
// in the same transaction (the security rules require the two to match).
const IN_LIMIT = 30;

export function createLikesApi({ db, fs, getUid }) {
  const { doc, collection, runTransaction, onSnapshot, query, where, serverTimestamp, increment } = fs;

  async function toggleLike(itemId) {
    const uid = getUid();
    const likeRef = doc(db, 'likes', `${itemId}_${uid}`);
    const itemRef = doc(db, 'items', itemId);
    return runTransaction(db, async (tx) => {
      const existing = await tx.get(likeRef);
      if (existing.exists()) {
        tx.delete(likeRef);
        tx.update(itemRef, { likeCount: increment(-1) });
        return false;
      }
      tx.set(likeRef, { itemId, uid, createdAt: serverTimestamp() });
      tx.update(itemRef, { likeCount: increment(1) });
      return true;
    });
  }

  /** onChange(Set of itemIds this phone has liked), live. Returns unsubscribe. */
  function watchMyLikes(itemIds, onChange) {
    const uid = getUid();
    const sets = [];
    const unsubs = [];
    for (let i = 0; i < itemIds.length; i += IN_LIMIT) {
      const idx = sets.length;
      sets.push(new Set());
      const q = query(collection(db, 'likes'), where('uid', '==', uid), where('itemId', 'in', itemIds.slice(i, i + IN_LIMIT)));
      unsubs.push(onSnapshot(q, (snap) => {
        sets[idx] = new Set(snap.docs.map((d) => d.data().itemId));
        onChange(new Set(sets.flatMap((s) => [...s])));
      }));
    }
    if (!itemIds.length) onChange(new Set());
    return () => unsubs.forEach((u) => u());
  }

  return { toggleLike, watchMyLikes };
}
