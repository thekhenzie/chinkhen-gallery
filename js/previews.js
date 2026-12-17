// Small preview images made on the guest's phone before upload. The original file is never
// touched; these are separate JPEGs for the feed (thumb) and the viewer (display).
const DISPLAY_EDGE = 1600;
const THUMB_EDGE = 400;
const POSTER_EDGE = 1000;

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read this photo')); };
    img.src = url; // <img> applies EXIF orientation, so iPhone portraits stay upright
  });
}

function fit(w, h, edge) {
  const s = Math.min(1, edge / Math.max(w, h));
  return [Math.round(w * s), Math.round(h * s)];
}

function drawScaled(source, sw, sh, edge) {
  const [w, h] = fit(sw, sh, edge);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, w, h);
  return c;
}

const toJpeg = (canvas, q) => new Promise((resolve, reject) =>
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make preview'))), 'image/jpeg', q));

/** { thumb, display, width, height } — width/height are the original's upright size. */
export async function makeImagePreviews(file) {
  const { img, url } = await loadImage(file);
  try {
    const width = img.naturalWidth, height = img.naturalHeight;
    const display = drawScaled(img, width, height, DISPLAY_EDGE);
    const thumb = drawScaled(display, display.width, display.height, THUMB_EDGE);
    return { thumb: await toJpeg(thumb, 0.78), display: await toJpeg(display, 0.85), width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const once = (el, ev) => new Promise((resolve, reject) => {
  el.addEventListener(ev, resolve, { once: true });
  el.addEventListener('error', () => reject(new Error('video error')), { once: true });
});
const within = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

/** { poster, durationSec, width, height }. If the browser can't read the video (some HEVC
 *  files on Android), everything is null and the upload still goes ahead. */
export async function makeVideoPoster(file) {
  const empty = { poster: null, durationSec: null, width: null, height: null };
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  try {
    v.src = url;
    await within(once(v, 'loadedmetadata'), 8000);
    const durationSec = Number.isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : null;
    const width = v.videoWidth || null, height = v.videoHeight || null;
    let poster = null;
    try {
      v.currentTime = Math.min(1, (v.duration || 2) / 2);
      await within(once(v, 'seeked'), 5000);
      if (v.videoWidth) poster = await toJpeg(drawScaled(v, v.videoWidth, v.videoHeight, POSTER_EDGE), 0.8);
    } catch { /* no frame: generic poster is used */ }
    return { poster, durationSec, width, height };
  } catch {
    return empty;
  } finally {
    v.removeAttribute('src'); v.load();
    URL.revokeObjectURL(url);
  }
}
