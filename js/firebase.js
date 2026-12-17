// Browser wiring: Firebase from the CDN (same major version as the tests use), the
// posts/likes APIs, and sign-in. Guests are signed in anonymously and invisibly.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import * as fs from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { getStorage, ref, uploadBytes, connectStorageEmulator } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js';
import {
  getAuth, connectAuthEmulator, signInAnonymously, onAuthStateChanged, GoogleAuthProvider,
  signInWithPopup, signInWithRedirect, getRedirectResult, signInWithCredential, signOut as fbSignOut,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { FIREBASE_CONFIG, ADMIN_EMAILS } from './config.js';
import { createPostsApi } from './posts.js';
import { createLikesApi } from './likes.js';
import { siteSettingsFor } from './window.js';

// Local test mode: http://localhost:8080/?emulator talks to the Firebase emulators
// (npm run dev), never to the real project.
export const DEV = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emulator');
const CONFIG = DEV
  ? { ...FIREBASE_CONFIG, apiKey: 'demo-key', projectId: 'demo-chinkhen-gallery', storageBucket: 'demo-chinkhen-gallery' }
  : FIREBASE_CONFIG;

export const app = initializeApp(CONFIG);
export const db = fs.initializeFirestore(app, DEV ? {} : { localCache: fs.persistentLocalCache() });
export const storage = getStorage(app);
export const auth = getAuth(app);
if (DEV) {
  fs.connectFirestoreEmulator(db, '127.0.0.1', 8081);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}

const getUid = () => {
  if (!auth.currentUser) throw new Error('Not signed in yet');
  return auth.currentUser.uid;
};
export const posts = createPostsApi({ db, fs, getUid });
export const likes = createLikesApi({ db, fs, getUid });

const firstAuthState = new Promise((resolve) => { const u = onAuthStateChanged(auth, (user) => { u(); resolve(user); }); });

/** Signs the phone in anonymously once; the same id is kept on this phone afterwards. */
export async function ensureGuestUser() {
  const user = (await firstAuthState) || auth.currentUser;
  if (user) return user;
  return (await signInAnonymously(auth)).user;
}

export function isAdminUser(user) {
  return !!user && !user.isAnonymous && user.emailVerified && ADMIN_EMAILS.includes(user.email);
}

/** Google sign-in for the admin page: popup on desktop, redirect on phones. */
export async function signInAdmin() {
  if (DEV) { // the auth emulator accepts a fake Google token
    const cred = GoogleAuthProvider.credential(JSON.stringify({ sub: 'dev-admin', email: ADMIN_EMAILS[0], email_verified: true }));
    return (await signInWithCredential(auth, cred)).user;
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const mobile = matchMedia('(pointer: coarse)').matches;
  if (mobile) { await signInWithRedirect(auth, provider); return null; }
  return (await signInWithPopup(auth, provider)).user;
}
export const finishAdminRedirect = () => getRedirectResult(auth).then((r) => r?.user || null);
export const signOut = () => fbSignOut(auth);
export const watchAuth = (cb) => onAuthStateChanged(auth, cb);

/** Uploads a preview JPEG; returns its storage path. */
export async function uploadPreview(blob, path) {
  await uploadBytes(ref(storage, path), blob, { contentType: 'image/jpeg', cacheControl: 'public,max-age=31536000,immutable' });
  return path;
}

/** Public URL for a preview path (no token needed: storage rules allow public read). */
export function previewUrl(path) {
  if (!path) return null;
  const host = DEV ? 'http://127.0.0.1:9199' : 'https://firebasestorage.googleapis.com';
  return `${host}/v0/b/${CONFIG.storageBucket}/o/${encodeURIComponent(path)}?alt=media`;
}

/** Live album status from the admin page: { until: Date|null, hidden: bool }. */
export function watchSite(cb) {
  return fs.onSnapshot(fs.doc(db, 'settings', 'rehearsal'), (snap) => {
    const d = snap.exists() ? snap.data() : {};
    cb({ until: d.until?.toDate?.() || null, hidden: d.hidden === true });
  }, () => cb({ until: null, hidden: false }));
}

/** Admin: set the album status, 'auto' | 'open' | 'hidden'. */
export function setSiteMode(mode) {
  const s = siteSettingsFor(mode);
  return fs.setDoc(fs.doc(db, 'settings', 'rehearsal'), { until: fs.Timestamp.fromDate(s.until), hidden: s.hidden });
}
