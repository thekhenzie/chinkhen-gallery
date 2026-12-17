// Browser wiring: Firebase from the CDN (same major version as the tests use), the
// posts/likes APIs, and sign-in. Guests are signed in anonymously and invisibly.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import * as fs from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { getStorage, ref, uploadBytes } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js';
import {
  getAuth, signInAnonymously, onAuthStateChanged, GoogleAuthProvider,
  signInWithPopup, signInWithRedirect, getRedirectResult, signOut as fbSignOut,
} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { FIREBASE_CONFIG, ADMIN_EMAILS } from './config.js';
import { createPostsApi } from './posts.js';
import { createLikesApi } from './likes.js';

export const app = initializeApp(FIREBASE_CONFIG);
export const db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache() });
export const storage = getStorage(app);
export const auth = getAuth(app);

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
  return `https://firebasestorage.googleapis.com/v0/b/${FIREBASE_CONFIG.storageBucket}/o/${encodeURIComponent(path)}?alt=media`;
}
