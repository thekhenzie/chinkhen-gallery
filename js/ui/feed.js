// The album pages: one block per guest post, updated live, loaded 20 posts at a time.
import { mosaicLayout } from '../mosaic.js';
import { displayName, timeAgo, fullTime } from '../format.js';
import { h, $, heartIcon, floatHearts } from './dom.js';

export function createFeed({ posts, likes, previewUrl, openViewer, onChange, isMine = () => false }) {
  const root = $('#feed');
  const end = $('#feed-end');
  const nodes = new Map(); // postId -> { el, sig }
  let liked = new Set();
  let current = [];
  let feed = null;
  let unLikes = () => {};
  let likeIds = '';
  let pill = null;
  let popNext = null; // post whose heart was just liked

  const tileSrc = (item, span) => previewUrl(item.kind === 'video' ? item.posterPath : (span === 'half' ? item.thumbPath || item.displayPath : item.displayPath || item.thumbPath));

  function tile(post, item, index, span, extra) {
    const portrait = item.height && item.width && item.height > item.width;
    const src = tileSrc(item, span);
    const label = `${item.kind === 'video' ? 'Video' : 'Photo'} ${index + 1} of ${post.items.length} from ${displayName(post.guestName)}`;
    return h('button', { class: `tile ${span}${span === 'full' && portrait ? ' portrait' : ''}`, type: 'button', 'aria-label': label, onclick: () => openViewer(post, index) },
      src ? h('img', { src, alt: '', loading: 'lazy', decoding: 'async' }) : h('span', { class: 'placeholder' }, item.kind === 'video' ? 'Video' : 'Photo'),
      item.kind === 'video' ? h('span', { class: 'play', 'aria-hidden': 'true' }) : null,
      extra ? h('span', { class: 'more', 'aria-hidden': 'true' }, `+${extra}`) : null);
  }

  function heartFor(post) {
    const total = post.items.reduce((s, i) => s + (i.likeCount || 0), 0);
    const cover = post.items[0];
    const pressed = post.items.some((i) => liked.has(i.id));
    const btn = h('button', { class: `heart${popNext === post.id ? ' pop' : ''}`, type: 'button', 'aria-pressed': String(pressed), 'aria-label': pressed ? 'Unlike' : 'Like',
      onclick: async () => {
        // In the feed, the heart likes the post's first photo (each photo can be liked in the viewer).
        const target = post.items.find((i) => liked.has(i.id)) || cover;
        if (!liked.has(target.id)) { // liking: pop the heart and let a few float up
          btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
          btn.setAttribute('aria-pressed', 'true');
          popNext = post.id; setTimeout(() => { popNext = null; }, 1000); // the redrawn heart pops too
          floatHearts(btn.querySelector('svg'));
        }
        try { await likes.toggleLike(target.id); } catch { /* rules or offline: count stays */ }
      } }, heartIcon(), total ? String(total) : '');
    return btn;
  }

  // "5 mins ago" with the exact time for anyone who long-presses or hovers.
  function timeEl(date) {
    return date
      ? h('time', { class: 'post-time', datetime: date.toISOString(), title: fullTime(date) }, timeAgo(date))
      : h('time', { class: 'post-time' }, 'Just now'); // still saving on the server
  }
  // Keep "Just now" / "5 mins ago" true while the page stays open.
  setInterval(() => {
    for (const t of root.querySelectorAll('time[datetime]')) t.textContent = timeAgo(new Date(t.getAttribute('datetime')));
  }, 60_000);

  function render(post) {
    const { tiles, extra } = mosaicLayout(post.items.length);
    return h('article', { class: 'post', 'data-id': post.id },
      h('div', { class: 'post-head' },
        h('span', { class: 'post-name' }, displayName(post.guestName), isMine(post) ? h('span', { class: 'you' }, ' (You)') : null),
        timeEl(post.createdAt?.toDate?.())),
      post.caption ? h('p', { class: 'post-caption' }, post.caption) : null,
      h('div', { class: 'mosaic' }, tiles.map((t, i) => tile(post, post.items[t.index], t.index, t.span, i === tiles.length - 1 ? extra : 0))),
      h('div', { class: 'post-foot' }, heartFor(post)));
  }

  const signature = (p) => JSON.stringify([isMine(p), !!p.createdAt, p.caption, p.guestName, p.items.map((i) => [i.id, i.likeCount, i.thumbPath, liked.has(i.id)])]);

  function anchor() {
    // Keep the reader's place when new posts arrive above (Safari has no scroll anchoring).
    const first = [...root.children].find((el) => el.getBoundingClientRect().bottom > 0);
    return first ? { el: first, top: first.getBoundingClientRect().top } : null;
  }

  function update(list) {
    const visible = list.filter((p) => p.items.length);
    const wasEmpty = !current.length;
    const newOnTop = current.length && visible[0] && visible[0].id !== current[0]?.id && !nodes.has(visible[0].id);
    current = visible;
    const a = anchor();
    const keep = new Set();
    const ordered = visible.map((p) => {
      keep.add(p.id);
      const sig = signature(p);
      const old = nodes.get(p.id);
      if (old && old.sig === sig) return old.el;
      const el = render(p);
      if (old) old.el.replaceWith(el);
      nodes.set(p.id, { el, sig });
      return el;
    });
    for (const [id, n] of nodes) if (!keep.has(id)) { n.el.remove(); nodes.delete(id); }
    ordered.forEach((el, i) => { if (root.children[i] !== el) root.insertBefore(el, root.children[i] || null); });
    if (a && a.el.isConnected && scrollY > 0) scrollBy(0, a.el.getBoundingClientRect().top - a.top);

    if (!visible.length) root.replaceChildren(h('div', { class: 'feed-empty' }, h('strong', {}, 'No photos yet'), 'Tap Share your photos to start the album.'));
    else if (wasEmpty) root.querySelector('.feed-empty')?.remove();
    if (newOnTop && scrollY > 600) showPill();
    end.hidden = !visible.length || feed?.hasMore();

    const ids = visible.flatMap((p) => p.items.map((i) => i.id));
    const key = ids.join(',');
    if (key !== likeIds) {
      likeIds = key;
      unLikes();
      unLikes = likes.watchMyLikes(ids, (set) => { liked = set; update(current); });
    }
    onChange?.(visible);
  }

  function showPill() {
    if (pill) return;
    pill = h('button', { class: 'new-pill', type: 'button', onclick: () => { $('.pages').scrollIntoView({ behavior: 'smooth' }); pill.remove(); pill = null; } }, 'New photos ↑');
    document.body.append(pill);
    setTimeout(() => { pill?.remove(); pill = null; }, 8000);
  }

  function start() {
    feed = posts.watchFeed(update, { pageSize: 20 });
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && feed.hasMore()) feed.loadMore();
    }, { rootMargin: '800px 0px' });
    io.observe($('#sentinel'));
  }

  return { start, isLiked: (id) => liked.has(id), getPost: (id) => current.find((p) => p.id === id) };
}
