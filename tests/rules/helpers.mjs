import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { ADMIN_EMAILS } from '../../js/config.js';
const swapAdmins = (r) => ADMIN_EMAILS.reduce((acc, e) => acc.replaceAll(`'${e}'`, `'${ADMIN}'`), r);

export const ADMIN = 'admin@test.example';
const OPEN_MS = 1803571200000, CLOSE_MS = 1806076799000;
let n = 0;

/** Rules from the repo with the admin email swapped in and the window moved so tests can run today.
 *  window: 'open' (now is inside), 'closed' (window ended yesterday).
 *  RULES_OVERRIDE=deny|allow swaps in a deliberately wrong ruleset (used to prove tests can fail). */
export function firestoreRules(window = 'open') {
  const o = process.env.RULES_OVERRIDE;
  if (o) return `rules_version='2'; service cloud.firestore { match /databases/{db}/documents { match /{d=**} { allow read, write: if ${o === 'allow'}; } } }`;
  const now = Date.now(), day = 86400000;
  const [a, b] = window === 'open' ? [now - day, now + day] : [now - 3 * day, now - day];
  return swapAdmins(readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'))
    .replace(`timestamp.value(${OPEN_MS})`, `timestamp.value(${a})`)
    .replace(`timestamp.value(${CLOSE_MS})`, `timestamp.value(${b})`);
}

export function storageRules() {
  const o = process.env.RULES_OVERRIDE;
  if (o) return `rules_version='2'; service firebase.storage { match /b/{bucket}/o { match /{a=**} { allow read, write: if ${o === 'allow'}; } } }`;
  return swapAdmins(readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8'));
}

export async function makeEnv({ window = 'open', storage = false } = {}) {
  return initializeTestEnvironment({
    projectId: `demo-gallery-${process.pid}-${++n}`,
    firestore: { rules: firestoreRules(window), host: '127.0.0.1', port: 8081 },
    ...(storage ? { storage: { rules: storageRules(), host: '127.0.0.1', port: 9199 } } : {}),
  });
}

export const guest = (env, uid = 'guest1') => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
export const admin = (env, verified = true) => env.authenticatedContext('admin1', { email: ADMIN, email_verified: verified }).firestore();
export { OPEN_MS, CLOSE_MS };
