# Guest Photo Gallery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Tasks 8–12 (anything a guest or admin looks at) ALSO REQUIRE the frontend-design:frontend-design skill, loaded before writing markup or CSS.

**Goal:** Build `gallery.chinkhen.site`. Guests scan a QR code, upload photos and videos with no login, and browse and like everyone's posts in an Instagram-style feed. Originals are saved byte-for-byte in Khen's Google Drive.

**Architecture:**
- A static site on GitHub Pages, with no build step and native ES modules.
- **Originals** go straight from the browser into a Drive folder, through resumable upload sessions started by a Google Apps Script web app.
- **Posts, likes, hide flags and small previews** live in a new, separate Firebase project (`chinkhen-gallery`), using Firestore, Storage, and Anonymous plus Google Auth.
- **One module, `js/original-upload.js`, hides where originals go**, so if the Drive test fails we can swap in Firebase Storage (Approach A) without touching anything else.

**Tech Stack:**
- Site: HTML, CSS, vanilla JS (ES modules), and the Firebase JS SDK v11 (modular build from the `https://www.gstatic.com/firebasejs/11.x/` CDN).
- Backend: Google Apps Script and Drive API v3 resumable uploads.
- Tests: Node 22 `node --test`, plus `@firebase/rules-unit-testing` against the Firebase Emulator.
- Hosting: GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-17-guest-gallery-design.md`. Read it before starting any task.

## Global Constraints

### Hosting and accounts
- Repo: `C:\Users\harol\Desktop\Wedding\wedding-gallery`. Domain: `gallery.chinkhen.site` (`CNAME` file plus a DNS CNAME record pointing `gallery` at the GitHub Pages host).
- **Never touch the invitation's Firebase project `khen-tine-wedding`** or its rules. The gallery uses its own new project.
- Admin allowlist: **only Khen's Google account** (the address is entered once in `js/config.js` and `firestore.rules` during Task 1). Admin checks require `request.auth.token.email_verified == true`.

### Limits and upload window
- Upload window: opens **2027-02-26T00:00:00+08:00**, closes **2027-03-26T23:59:59+08:00**. Admins can upload any time. Enforced in three places: the page, `firestore.rules` and Apps Script.
- Limits: video length **≤ 180 s**, file size **≤ 2 GB** (2 × 1024³ bytes), **≤ 20 files per post**, guest name ≤ 40 chars (blank shows as "A guest"), caption ≤ 280 chars.
- Originals are never re-encoded. Previews: thumbnail **~400 px** on the long edge, display version **~1600 px**, JPEG.
- Drive file name: `YYYYMMDD-HHMMSS_<guest-name>_<original-filename>`, in Manila time. Drive folder name: **Khen & Tine – Guest Photos**.
- Posts go live immediately. Hidden posts and items must be **unreadable by guests under the rules**, not just filtered out in the page.
- Likes: one per phone (anonymous uid) per item. Tapping again removes the like.
- Firebase is on the Blaze plan with a **$5 budget alert**.

### Design direction (applies to every screen)
- **Palette:** copy the tokens verbatim from the invitation (`khen-justine-wedding/index.html` `:root`):
  - `--velvet #4a6580`, `--velvet-deep #2f4359`, `--velvet-light #6e8aa5`, `--navy #1c2a3a`
  - `--ivory #f8f6f1`, `--pina #efebe2`, `--champagne #e6d8bf`
  - `--gold #b8924a`, `--gold-light #e3cb8f`, `--gold-deep #8f6d2f`
  - `--ink #26323f`, `--ink-soft #55606b`, `--line #d9cfbd`
  - plus `--foil` (the gold gradient), `--velvet-bg` and `--noise`
- **Type:** names in `Great Vibes`, accents in `Pinyon Script`, everything else in `Cormorant Garamond`. Self-host the woff2 files copied from `khen-justine-wedding/assets/fonts/`.
- **Monogram:** `assets/kt-monogram.svg`, copied from the invitation. Never redraw it.
- **Concept, "a keepsake album that fills itself in":**
  - Ivory and piña paper with the noise texture, a velvet-blue hero band, and thin gold-foil hairlines between posts.
  - Photos sit flush in the mosaic. The polaroid treatment appears only in the upload animation.
  - The overall feel is quiet and editorial, not a social-media clone. No bright accent colors and no emoji-heavy UI.
- **Mobile first, and fast on bad Wi-Fi:**
  - Body text ≥ 17 px, and form inputs ≥ 16 px so iOS doesn't zoom in.
  - Tap targets ≥ 44 px.
  - The page works one-handed: the primary action sits in the bottom thumb zone.
  - Respect `prefers-reduced-motion`.
  - On desktop, center the page in a column 480 px wide.
- Guest-facing copy comes from the spec: "Share your photos", "Wrapping your photos with love…", "Please keep this page open", "Thank you for sharing!", "Shared by {name} · {i} of {n}", "Video is still processing. Check back in a few minutes.", "Thank you for sharing your memories with us".

## Review Focus

1. **iPhone portrait photos come out sideways.** Previews must respect EXIF orientation, so a portrait photo stays portrait (Task 6).
2. **A guest locks their phone or switches apps mid-video.** On return, the upload resumes from the last byte Drive confirmed, without starting over or losing the file. The upload screen also asks the guest to keep the page open (Tasks 2, 7).
3. **A guest double-taps "Post", or the network drops right after posting.** Exactly one post is created, never two (Task 7).
4. **A video whose length the browser can't read** (for example HEVC on some Android Chrome builds). The upload is accepted, a generic video poster is used, and the 2 GB cap still applies (Tasks 3, 6).
5. **Guest names with emoji, slashes or very long text.** The Drive file name stays valid and readable, and the feed shows the name safely, never as raw HTML (Tasks 3, 9).

---

## File Structure

```
wedding-gallery/
  CNAME                      gallery.chinkhen.site
  index.html                 guest page shell (landing, share sheet, upload screen, feed, viewer)
  admin.html                 admin page
  print.html                 printable QR cards (4 per sheet)
  assets/                    kt-monogram.svg, hero.jpg, video-poster.svg, fonts/*.woff2
  css/tokens.css             palette, type, spacing, motion tokens
  css/gallery.css            guest page styles
  css/admin.css, css/print.css
  js/config.js               FIREBASE_CONFIG, APPS_SCRIPT_URL, ADMIN_EMAILS, UPLOAD_OPENS, UPLOAD_CLOSES, LIMITS
  js/window.js               isUploadOpen()
  js/validate.js             validateFile(), validatePost()
  js/naming.js               driveFileName()
  js/format.js               timeAgo(), displayName()
  js/mosaic.js               mosaicLayout()
  js/chunking.js             CHUNK_SIZE, nextChunk(), parseRangeHeader()
  js/firebase.js             app, db, storage, auth, ensureGuestUser(), signInAdmin()
  js/posts.js                createPost(), watchFeed(), loadMore(), watchCounts(), setHidden()
  js/likes.js                toggleLike(), watchMyLikes()
  js/previews.js             makeImagePreviews(), makeVideoPoster(), uploadPreview()
  js/original-upload.js      uploadOriginal(): the single swappable module (Drive implementation)
  js/original-upload-firebase.js   Approach A implementation (written only if Task 2 is a no-go)
  js/upload-queue.js         createUploadQueue(): pure state machine
  js/upload-flow.js          runPostUpload(): wires queue, previews, originals, createPost
  js/ui/landing.js, share-sheet.js, upload-screen.js, feed.js, viewer.js, admin.js, print.js
  apps-script/Code.gs        doPost router: start / finish
  apps-script/lib.gs         pure helpers (also loaded by Node tests via vm)
  apps-script/appsscript.json
  firestore.rules, storage.rules, firebase.json, .firebaserc
  tests/*.test.mjs           node --test unit tests
  tests/rules/*.test.mjs     emulator rules tests
  tests/browser/previews.html   in-browser check for canvas previews
  tools/spike-upload.html    Task 2 go/no-go page
  package.json               devDependencies only (firebase-tools, @firebase/rules-unit-testing, firebase, http-server)
  README.md                  setup, deploy, rehearsal checklist
```

## Firestore data model (used by Tasks 4, 5, 7, 9, 10, 11)

- `posts/{postId}`: `{ guestName: string, caption: string, authorUid: string, itemCount: int 1–20, photoCount: int, videoCount: int, hidden: false, createdAt: timestamp }`. Its `postId` is generated on the client **before** uploading starts, which makes retries idempotent.
- `items/{itemId}`: `{ postId, authorUid, kind: 'photo'|'video', order: int, thumbPath, displayPath|null, posterPath|null, driveFileId, originalUrl, width, height, durationSec|null, likeCount: 0, hidden: false, createdAt }`
- `likes/{itemId}_{uid}`: `{ itemId, uid, createdAt }`
- Counts on the landing page come from `getCountFromServer` on `items` where `hidden == false` and `kind == 'photo'` (and the same for videos). They refresh when the feed snapshot changes.

---

### Task 1: Tooling, repo, hosting, and the Firebase project

**Files:** Create `package.json`, `CNAME`, `README.md`, `index.html` (placeholder "Coming soon" using the monogram), `firebase.json`, `.firebaserc`, `js/config.js`, `.gitignore` (`node_modules/`).

**Interfaces:**
- Produces: `js/config.js`, which exports these:
  - `FIREBASE_CONFIG` (object)
  - `APPS_SCRIPT_URL` (string, filled in during Task 2)
  - `ADMIN_EMAILS` (string[])
  - `UPLOAD_OPENS = new Date('2027-02-26T00:00:00+08:00')`
  - `UPLOAD_CLOSES = new Date('2027-03-26T23:59:59+08:00')`
  - `LIMITS = { maxVideoSec: 180, maxBytes: 2 * 1024 ** 3, maxFiles: 20, maxName: 40, maxCaption: 280 }`
- Produces: `npm test` (which runs `node --test tests/`) and `npm run test:rules` (which runs `firebase emulators:exec --only firestore,storage "node --test tests/rules/"`).

Steps:
- [ ] **Step 1:** Install Node 22 LTS and Temurin JDK 21. The machine currently has Node 8 and no Java.
  - Run `winget install OpenJS.NodeJS.LTS EclipseAdoptium.Temurin.21.JDK`, then open a new shell.
  - Verify: `node --version` shows `v22.*`, and `java -version` shows `21`.
- [ ] **Step 2:** Install dev dependencies.
  - Run `npm i -D firebase-tools @firebase/rules-unit-testing firebase http-server`.
  - Add the `test`, `test:rules` and `serve` (`http-server -p 8080 -c-1`) scripts.
  - Verify: `npm test` exits 0, with no tests yet.
- [ ] **Step 3 (Khen does this, with click-by-click instructions in README):**
  1. Create the Firebase project `chinkhen-gallery` in the asia-southeast1 region.
  2. Upgrade it to Blaze and set a $5 budget alert.
  3. Enable Firestore, Storage, the Anonymous auth provider and the Google auth provider.
  4. Add `gallery.chinkhen.site` and `localhost` to the authorized domains.
  5. Register a web app and paste its config into `js/config.js`.
  6. Give the Google account email to put in `ADMIN_EMAILS`.
- [ ] **Step 4 (Khen):** Create the GitHub repo `chinkhen-gallery` with `gh repo create`. Turn on Pages from `main` at the root. Add the DNS record CNAME `gallery` → `<user>.github.io`, then turn on "Enforce HTTPS".
  - Verify: `https://gallery.chinkhen.site` shows the placeholder with a valid certificate.
- [ ] **Step 5:** Commit and push.

### Task 2: Drive upload spike — GO / NO-GO gate

This is the riskiest part of the design. **Nothing in Tasks 6–12 starts until this gate is passed or the fallback is chosen.**

**Files:** Create `js/chunking.js`, `apps-script/lib.gs`, `apps-script/Code.gs`, `apps-script/appsscript.json`, `js/original-upload.js`, `tools/spike-upload.html`. Tests: `tests/chunking.test.mjs`, `tests/apps-script-lib.test.mjs`.

**Interfaces:**
- Produces from `js/chunking.js`:
  - `CHUNK_SIZE = 8 * 1024 * 1024`, a multiple of 256 KiB as Drive requires.
  - `nextChunk(offset: number, total: number) -> { start, end }`, where `end` is exclusive.
  - `parseRangeHeader(h: string|null) -> number`, the next offset. For example `"bytes=0-8388607"` gives `8388608`, and `null` gives `0`.
- Produces from `apps-script/lib.gs`:
  - `checkStart({ name, mimeType, size, origin }, now: Date, cfg) -> { ok: true } | { ok: false, error: string }`
  - `buildDriveName(date: Date, guestName: string, originalName: string) -> string`, the same rules as `js/naming.js`. Kept as a copy because Apps Script can't import ES modules, and a test asserts both give identical output.
- Produces the web app protocol. The browser sends `POST APPS_SCRIPT_URL` with body `text/plain` JSON, which avoids a CORS preflight:
  - `{action:'start', name, mimeType, size, guestName, origin}` → `{ok, sessionUrl}`
  - `{action:'finish', fileId}` → `{ok, fileId, viewUrl}`. Finishing sets the file to anyone-with-link VIEW and verifies its parent is the gallery folder.
  - The Apps Script `cfg` holds `FOLDER_ID`, the `ALLOWED_ORIGINS` list (`https://gallery.chinkhen.site` and `http://localhost:8080`), `MAX_BYTES`, `OPENS`, `CLOSES`, and the `ADMIN_OVERRIDE_UNTIL` script property used for testing before the window opens.
- Produces from `js/original-upload.js`:
  - `uploadOriginal(file: File, { guestName: string, takenAt: Date, onProgress(sent, total), signal: AbortSignal }) -> Promise<{ provider: 'drive', fileId: string, url: string }>`
  - It resumes after any network error or a `visibilitychange` back to visible by sending `PUT sessionUrl` with `Content-Range: bytes */<total>` and reading the `Range` header from the 308 response.

Steps:
- [ ] **Step 1: Write failing tests**
  - `tests/chunking.test.mjs`:
    - `nextChunk(0, 20_000_000)` gives `{start:0, end:8388608}`.
    - The last chunk ends at `total`.
    - `parseRangeHeader('bytes=0-8388607')` gives `8388608`.
    - `parseRangeHeader(null)` gives `0`.
  - `tests/apps-script-lib.test.mjs`, which loads `lib.gs` with `vm.runInNewContext`:
    - `checkStart` rejects `size: 2*1024**3 + 1` with `'too_large'`.
    - It rejects `mimeType: 'application/pdf'` with `'bad_type'`.
    - It rejects `origin: 'https://evil.example'` with `'bad_origin'`.
    - It rejects `now` after `CLOSES` with `'closed'`.
    - It accepts a 1.9 GB `video/quicktime` inside the window.
    - `buildDriveName(new Date('2027-02-26T07:30:12Z'), 'Tita Marites', 'IMG_1234.HEIC')` gives `'20270226-153012_Tita-Marites_IMG_1234.HEIC'`.
- [ ] **Step 2:** Run `npm test`. Expect FAIL, because the modules don't exist yet.
- [ ] **Step 3:** Implement `chunking.js` and `lib.gs`. Then implement `Code.gs`:
  - `doPost` parses the JSON and routes by `action`.
  - `start` calls `checkStart`, then makes `UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', {method:'post', headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken(), 'X-Upload-Content-Type':mimeType, 'X-Upload-Content-Length':size, Origin: origin}, contentType:'application/json', payload: JSON.stringify({name: buildDriveName(...), parents:[FOLDER_ID]})})` and returns the `Location` header.
  - `finish` uses `DriveApp.getFileById`, checks the parent, then calls `setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW)`.
  - Setting the Origin header is what lets the browser PUT straight to the session URL.
- [ ] **Step 4:** Run `npm test`. Expect PASS.
- [ ] **Step 5:** Implement `js/original-upload.js` and `tools/spike-upload.html`. The spike page has a file picker and a progress bar, and logs every chunk, retry and resume.
- [ ] **Step 6 (Khen):** Create the Drive folder and put its ID in the script properties. Deploy the web app with "Execute as: me" and "Who has access: Anyone". Authorize it, and put the URL in `config.js`. Deploy the spike page to Pages.
- [ ] **Step 7: GO/NO-GO test on real phones** at `https://gallery.chinkhen.site/tools/spike-upload.html`. Every case must pass:
  - (a) iPhone Safari: a 3-minute 4K video.
  - (b) Android Chrome: a 3-minute video.
  - (c) iPhone: lock the screen for 30 s mid-upload, then unlock. The upload resumes and finishes.
  - (d) Turn Wi-Fi off for 10 s mid-upload. The upload resumes.
  - (e) Five photos picked at once.
  - In every case, the Drive file's byte size equals the size on the phone, the name matches `buildDriveName`, and the file opens with "anyone with link".
- [ ] **Step 8:** Write the result in `README.md` under "Spike result", then commit.
  - **If any case fails and can't be fixed in one more attempt: NO-GO.** Write `js/original-upload-firebase.js`:
    - Same signature, but returns `{provider:'firebase', fileId: storagePath, url: downloadURL}`.
    - Uses `uploadBytesResumable` to `originals/{uid}/{postId}/{name}`.
  - Re-run Step 7 against it, then make `original-upload.js` re-export the Firebase version.
  - Tell Khen that the Approach A cost (~$20–50) now applies, and that the originals need copying to Drive after March 26.

### Task 3: Pure logic modules

**Files:** Create `js/window.js`, `js/validate.js`, `js/naming.js`, `js/format.js`, `js/mosaic.js`. Tests: `tests/logic.test.mjs`.

**Interfaces:**
- Consumes `LIMITS`, `UPLOAD_OPENS` and `UPLOAD_CLOSES` from `config.js`.
- Produces these functions:
  - `isUploadOpen(now: Date, { isAdmin: boolean }) -> 'before'|'open'|'closed'`. Admins always get `'open'`.
  - `validateFile({ type: string, size: number, durationSec: number|null }) -> { ok: true } | { ok: false, reason: 'too_long'|'too_large'|'bad_type' }`
  - `validatePost(files: File[]) -> { ok, reason?: 'too_many'|'empty' }`
  - `driveFileName(date, guestName, originalName) -> string`
  - `displayName(raw: string) -> string`, which trims, collapses whitespace, cuts to 40 chars, and returns `'A guest'` when blank.
  - `timeAgo(then: Date, now: Date) -> string`, giving `'just now'`, `'5m ago'`, `'2h ago'`, `'3d ago'`, or `'Feb 26'`.
  - `mosaicLayout(n: number) -> { tiles: Array<{ index, span: 'full'|'half'|'tall' }>, extra: number }`. It shows at most 4 tiles, and `extra = n - 4` when `n > 4`.

Steps:
- [ ] **Step 1:** Write the failing tests in `tests/logic.test.mjs`:
  - `isUploadOpen`:
    - `2027-02-25T23:59:59+08:00` gives `'before'`.
    - `2027-02-26T00:00:00+08:00` gives `'open'`.
    - `2027-03-27T00:00:00+08:00` gives `'closed'`.
    - With `isAdmin: true`, the closed date gives `'open'`.
  - `validateFile`:
    - `{type:'video/mp4', size: 5e8, durationSec: 181}` gives `too_long`.
    - `durationSec: 180` gives ok.
    - `durationSec: null` with `size: 1e9` gives ok (Review Focus 4).
    - `size: 2*1024**3 + 1` gives `too_large`.
    - `type: 'image/heic'` gives ok.
    - `type: 'application/zip'` gives `bad_type`.
  - `validatePost`: 21 files gives `too_many`, and 0 files gives `empty`.
  - `driveFileName` (Review Focus 5):
    - The name `'Jerome 🥂 / best man'` gives a segment with no `/`, `\`, `:`, `*`, `?`, `"`, `<`, `>` or `|`, and the emoji is dropped.
    - A 200-character name is cut to 40 characters.
    - A blank name gives `'guest'`.
    - The output equals `buildDriveName` from `lib.gs` for 5 sample inputs.
  - `displayName('   ')` gives `'A guest'`.
  - `mosaicLayout`:
    - `mosaicLayout(1)` gives one `'full'` tile.
    - `mosaicLayout(3)` gives `['tall','half','half']`.
    - `mosaicLayout(9)` gives 4 tiles with `extra === 5`.
- [ ] **Step 2:** Run `npm test`. Expect FAIL.
- [ ] **Step 3:** Implement each module. Use `Intl.DateTimeFormat` with `timeZone: 'Asia/Manila'` for the Drive name timestamp.
- [ ] **Step 4:** Run `npm test`. Expect PASS.
- [ ] **Step 5:** Commit.

### Task 4: Security rules

**Files:** Create `firestore.rules`, `storage.rules`. Tests: `tests/rules/firestore.test.mjs`, `tests/rules/storage.test.mjs`.

**Interfaces:**
- Firestore rules use these helper functions:
  - `isAdmin()`, which checks `request.auth.token.email in [ADMIN_EMAILS]` and `email_verified`.
  - `isSignedIn()`.
  - `windowOpen()`, which checks `request.time` between the two timestamps.
- Firestore rules:
  - `posts`:
    - Guests can `get` and `list` only when `resource.data.hidden == false`. Admins can read everything.
    - `create` requires `isSignedIn() && (windowOpen() || isAdmin())`, `authorUid == request.auth.uid`, `hidden == false`, `createdAt == request.time`, `itemCount` from 1 to 20, `guestName.size() <= 40`, and `caption.size() <= 280`.
    - Only an admin can `update`, and only the `hidden` field.
    - Nobody can `delete`.
  - `items`:
    - Reads follow the same rule as posts.
    - `create` follows the same pattern, and also requires `likeCount == 0` and `exists` on the parent post with `getAfter`, so the post and its items are created in one batch.
    - `update` is allowed for (a) an admin changing only `hidden`, or (b) anyone signed in changing only `likeCount` by exactly ±1, when `existsAfter(likes/{itemId}_{uid})` agrees with the direction.
  - `likes`: `create` and `delete` are allowed only for your own uid, and the doc ID must equal `itemId + '_' + request.auth.uid`. Signed-in users can read.
- Storage rules:
  - `previews/{uid}/{postId}/{file}`: anyone can read. Writes require `request.auth.uid == uid`, `contentType` of `image/jpeg`, and size under 3 MB.
  - `originals/{uid}/{postId}/{file}` (Approach A only): same-uid writes under 2 GB with an `image/*` or `video/*` content type. Only admins can read.

Steps:
- [ ] **Step 1:** Write the failing tests:
  - A guest can't read a post with `hidden: true` (Global Constraint).
  - A guest can't `list` posts without a `where('hidden','==',false)` filter.
  - A guest can't create a post with `hidden: true`, or one with `authorUid` set to someone else.
  - A guest can't create a post after `CLOSES`. Use `withSecurityRulesDisabled` to seed data, and a rules copy where `CLOSES` is in the past.
  - A guest can't set `hidden`. An admin can. A signed-in user whose email is unverified can't.
  - Two likes from the same uid fail (the doc already exists).
  - `likeCount += 2` fails.
  - A like plus an increment in one batch passes.
  - Storage: a guest can't write to another uid's path, and a 4 MB preview is rejected.
- [ ] **Step 2:** Run `npm run test:rules`. Expect FAIL.
- [ ] **Step 3:** Write the rules.
- [ ] **Step 4:** Run `npm run test:rules`. Expect PASS.
- [ ] **Step 5:** Deploy with `npx firebase deploy --only firestore:rules,storage`, then commit.

### Task 5: Data layer

**Files:** Create `js/firebase.js`, `js/posts.js`, `js/likes.js`. Test: `tests/rules/data-layer.test.mjs`, which runs against the emulator through `connectFirestoreEmulator`.

**Interfaces:**
- `firebase.js` exports `db`, `storage` and `auth`, plus:
  - `ensureGuestUser() -> Promise<User>`, which signs in anonymously once and keeps the same user on that phone afterward.
  - `signInAdmin() -> Promise<User>`, which uses a Google popup on desktop or a redirect on mobile.
  - `isAdminUser(user) -> boolean`.
- `posts.js` exports:
  - `newPostId() -> string`
  - `createPost({ postId, guestName, caption, items: ItemInput[] }) -> Promise<void>`. It writes the post and all its items in **one `writeBatch`**, using `setDoc` with the pre-generated IDs. That makes it idempotent: running it twice with the same `postId` leaves one post (Review Focus 3).
  - `watchFeed(onChange: (posts: PostWithItems[]) => void, { pageSize: 20 }) -> unsubscribe`
  - `loadMore() -> Promise<boolean>`
  - `watchCounts(onChange: ({ photos, videos }) => void) -> unsubscribe`
  - `setHidden(kind: 'post'|'item', id: string, hidden: boolean) -> Promise<void>`
- `ItemInput` is `{ itemId, kind, order, thumbPath, displayPath, posterPath, driveFileId, originalUrl, width, height, durationSec }`.
- `likes.js` exports:
  - `toggleLike(itemId) -> Promise<boolean>`, which returns the new liked state. It runs a transaction that creates or deletes `likes/{itemId}_{uid}` and changes `likeCount` by ±1.
  - `watchMyLikes(itemIds: string[], onChange: (Set<string>) => void) -> unsubscribe`

Steps:
- [ ] **Step 1:** Write the failing tests:
  - Calling `createPost` twice with the same `postId` results in 1 post and N items.
  - `watchFeed` never emits a hidden post.
  - Calling `toggleLike` twice brings the count back to 0, and two different users give a count of 2.
  - `setHidden` as an admin removes the post from the next `watchFeed` emission.
- [ ] **Step 2:** Run `npm run test:rules`. Expect FAIL.
- [ ] **Step 3:** Implement. `watchFeed` uses `onSnapshot` on `query(posts, where('hidden','==',false), orderBy('createdAt','desc'), limit(n))` and fetches each page's items with `where('postId','in', ids)` in chunks of 10 (Firestore's `in` limit). Add the composite indexes to `firestore.indexes.json`.
- [ ] **Step 4:** Run `npm run test:rules`. Expect PASS.
- [ ] **Step 5:** Commit.

### Task 6: Previews in the browser

**Files:** Create `js/previews.js`, `tests/browser/previews.html`, `assets/video-poster.svg`, and the fixtures `tests/fixtures/portrait-exif6.jpg` and `tests/fixtures/landscape.jpg`.

**Interfaces:**
- `makeImagePreviews(file: File) -> Promise<{ thumb: Blob, display: Blob, width: number, height: number }>`. It uses `createImageBitmap(file, { imageOrientation: 'from-image' })` and a canvas, with long edges of 400 and 1600 and JPEG quality 0.78 and 0.85.
- `makeVideoPoster(file: File) -> Promise<{ poster: Blob|null, durationSec: number|null, width, height }>`. It uses a hidden `<video>` with `preload=metadata`, seeks to `min(1, duration/2)`, and draws to a canvas. If loading fails or takes more than 8 s, it returns `{poster:null, durationSec:null}` (Review Focus 4).
- `uploadPreview(blob, path: string) -> Promise<string>`. It puts the blob at `previews/{uid}/{postId}/{itemId}-{thumb|display|poster}.jpg` and returns the storage path.

Steps:
- [ ] **Step 1:** Write `tests/browser/previews.html`. It runs assertions in the page and shows PASS or FAIL:
  - For `portrait-exif6.jpg`, the display preview has `height > width` (Review Focus 1).
  - The display's long edge is ≤ 1600, and the thumbnail's is ≤ 400.
  - A corrupt video blob makes `makeVideoPoster` resolve to `{poster:null, durationSec:null}` within 9 s.
- [ ] **Step 2:** Run `npm run serve` and open `http://localhost:8080/tests/browser/previews.html` in Chrome, and on an iPhone over the deployed site. Expect FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Re-run on both. Expect all PASS.
- [ ] **Step 5:** Commit.

### Task 7: Upload orchestration

**Files:** Create `js/upload-queue.js`, `js/upload-flow.js`. Test: `tests/upload-queue.test.mjs`.

**Interfaces:**
- `createUploadQueue(files: Array<{ id, size }>, { concurrency: 2, maxAttempts: 3 }) -> Queue`
  - `Queue` has `next() -> id|null`, `progress(id, sent)`, `done(id, result)`, `fail(id, err)`, `retry(id)`, `skip(id)` and `snapshot()`.
  - `snapshot()` returns `{ items: [{ id, status: 'waiting'|'uploading'|'done'|'failed'|'skipped', attempts, sent }], sentBytes, totalBytes, canPost: boolean, finished: boolean }`.
  - `canPost` is true when every item is `done` or `skipped` and at least one is `done`.
- `runPostUpload({ files: File[], guestName, caption, onState: (QueueSnapshot) => void, signal }) -> Promise<{ postId, posted: number, skipped: number }>`. It does the following:
  - Gets the `postId` up front.
  - For each file: makes the preview or poster, uploads it, then calls `uploadOriginal`.
  - Calls `createPost` once, when `canPost` is true.
  - Holds a Screen Wake Lock while running, where supported.
  - Sets a `beforeunload` warning while unfinished.
  - Re-calls `uploadOriginal` (which resumes) on `visibilitychange` to visible (Review Focus 2).

Steps:
- [ ] **Step 1:** Write the failing tests in `tests/upload-queue.test.mjs`:
  - With concurrency 2, `next()` returns at most 2 IDs before a `done`.
  - The 3rd failure of the same item leaves it `failed`, and `next()` doesn't return it again.
  - `skip` on a failed item, with the other items `done`, gives `canPost === true` (partial post, approved in the spec).
  - With all items skipped, `canPost === false`.
  - `sentBytes` is the sum of each item's latest `sent`.
  - Calling `done` twice on the same ID doesn't double-count.
- [ ] **Step 2:** Run `npm test`. Expect FAIL.
- [ ] **Step 3:** Implement the queue.
- [ ] **Step 4:** Run `npm test`. Expect PASS.
- [ ] **Step 5:** Implement `upload-flow.js`. Guard the Post action with an in-flight flag on top of the idempotent `postId` (Review Focus 3).
- [ ] **Step 6:** Check by hand on localhost against the emulators and the live Apps Script, with 3 photos and 1 video. Then commit.

### Task 8: Design system, landing, share sheet, upload screen

**REQUIRED:** load frontend-design:frontend-design first. Follow the Design direction in Global Constraints.

**Files:** Create `css/tokens.css`, `css/gallery.css`, `index.html` (replacing the placeholder), `js/ui/landing.js`, `js/ui/share-sheet.js`, `js/ui/upload-screen.js`, and copy in `assets/hero.jpg` (Khen picks the photo) and `assets/fonts/*`.

**Interfaces:**
- Consumes `isUploadOpen`, `validateFile`, `validatePost`, `displayName`, `runPostUpload`, `watchCounts` and `ensureGuestUser`.
- `index.html` has these regions:
  - `#landing`: velvet hero, monogram, "Khen & Tine" in Great Vibes, `02 · 26 · 27`, the live count line "N photos · M videos collected", and the primary **Share your photos** button pinned in the thumb zone.
  - `#share-sheet`: a bottom sheet with the name field (placeholder "Your name (optional)"), the message field ("Say something about your photos (optional)"), a file input with `accept="image/*,video/*" multiple`, a selected-files strip with remove buttons, and inline validation messages for `too_long`, `too_large`, `too_many` and `bad_type`.
  - `#upload-screen`: polaroid stack animation, "Wrapping your photos with love…", a progress bar, "Photo i of n · Please keep this page open", a Retry or Skip control on each failed file, and a "Post what's uploaded" button when `canPost` is true and something has failed.
  - `#thanks`: "Thank you for sharing!" and a button to the feed.
- Window states:
  - `'before'`: the share button reads "Uploads open on the wedding day".
  - `'closed'`: it's replaced by "Thank you for sharing your memories with us".

Steps:
- [ ] **Step 1:** Write `tokens.css` with the palette and type scale.
- [ ] **Step 2:** Build the four regions mobile-first.
- [ ] **Step 3:** Check at 375 × 812 and 430 × 932 in Chrome DevTools and on a real iPhone:
  - The share button is reachable one-handed.
  - Inputs don't zoom the page.
  - Validation messages appear for a 4-minute video and for 21 files.
  - With reduced motion turned on, the polaroid animation becomes a fade.
  - Run a Lighthouse mobile check, aiming for accessibility ≥ 95 and performance ≥ 90 on the landing page.
- [ ] **Step 4:** Commit.

### Task 9: Feed

**REQUIRED:** frontend-design.

**Files:** Create `js/ui/feed.js` and add to `css/gallery.css`.

**Interfaces:**
- Consumes `watchFeed`, `loadMore`, `mosaicLayout`, `timeAgo`, `displayName`, `watchMyLikes` and `toggleLike`.
- Produces `openViewer(post: PostWithItems, index: number)`, which is called on a tile tap and implemented in Task 10.
- Each post card shows the name, the time ago, the caption, the mosaic (with a "+N" overlay on the 4th tile), a heart with the total like count for the post's items, and a ▶ badge on video tiles.
- Gold-foil hairlines separate posts. Thumbnails use `loading="lazy"`, fixed aspect boxes (no layout shift) and a piña-colored placeholder.
- An `IntersectionObserver` sentinel calls `loadMore`.
- **All user text goes in with `textContent`, never `innerHTML`** (Review Focus 5).
- New posts from others slide in at the top without moving the reader's scroll position. If the reader has scrolled down, show a "New photos ↑" pill instead.

Steps:
- [ ] **Step 1:** Implement the feed.
- [ ] **Step 2:** Verify against the emulator, seeded with 60 posts:
  - Scrolling loads all 60 in pages.
  - A post whose caption is `<img src=x onerror=alert(1)>` renders as plain text.
  - Hiding a post from a second tab removes it live.
  - Scrolling stays smooth on a mid-range Android phone.
- [ ] **Step 3:** Commit.

### Task 10: Viewer

**REQUIRED:** frontend-design.

**Files:** Create `js/ui/viewer.js` and add to `css/gallery.css`.

**Interfaces:**
- `openViewer(post, index)` opens a full-screen dialog (`<dialog>`, which keeps focus inside it):
  - Swipe left and right, and arrow keys on desktop.
  - The caption line reads "Shared by {displayName} · {i} of {n}".
  - Double-tap or the heart button calls `toggleLike`, with a gold heart burst animation.
  - Photos show the `display` image, plus an "Open original" link to `originalUrl` in a new tab.
  - Videos show the poster until tapped, then an `<iframe src="https://drive.google.com/file/d/{driveFileId}/preview" allow="autoplay">`. If the item is less than 10 minutes old, show the line "Video is still processing. Check back in a few minutes." under the player.
  - Swipe down or Esc closes it.

Steps:
- [ ] **Step 1:** Implement the viewer.
- [ ] **Step 2:** Verify on an iPhone and an Android phone:
  - Swiping across 4 items works.
  - A double-tap like updates the feed count.
  - A video uploaded in Task 2 plays.
  - "Open original" opens the Drive file.
  - The back button closes the viewer instead of leaving the site (push a history state when it opens).
- [ ] **Step 3:** Commit.

### Task 11: Admin page

**REQUIRED:** frontend-design (same tokens, plainer layout).

**Files:** Create `admin.html`, `css/admin.css`, `js/ui/admin.js`.

**Interfaces:**
- Consumes `signInAdmin`, `isAdminUser`, `setHidden`, `watchCounts`, and an admin-only `watchAdminFeed(onChange)`, which is added to `posts.js` and includes hidden items marked as hidden.
- Shows "Sign in with Google". A non-admin account sees "This page is for Khen only." and is signed out.
- Shows totals: posts, photos, videos, and hidden items.
- Each post and each item gets a **Hide / Unhide** toggle. Hidden items appear dimmed with a "Hidden" tag.
- **Download all**: a button that opens the Drive folder (`https://drive.google.com/drive/folders/{FOLDER_ID}`), with the hint "In Drive, right-click the folder → Download (Drive zips it), or sync it with Google Drive for desktop."
- A link to `print.html`.

Steps:
- [ ] **Step 1:** Add a failing test to `tests/rules/data-layer.test.mjs`: as a guest, `watchAdminFeed` is denied, and as an admin it includes a hidden post.
- [ ] **Step 2:** Run `npm run test:rules`. Expect FAIL.
- [ ] **Step 3:** Implement `watchAdminFeed` and the page.
- [ ] **Step 4:** Run `npm run test:rules`. Expect PASS. Then check by hand: hiding an item removes it from a guest phone's feed within 2 s, and signing in with a different Google account is refused.
- [ ] **Step 5:** Commit.

### Task 12: Printable QR cards

**REQUIRED:** frontend-design.

**Files:** Create `print.html`, `css/print.css`, `js/ui/print.js`, and `assets/qr.svg`.

**Interfaces:**
- 4 cards per A4/Letter page, with cut marks.
- Each card has the monogram, "Khen & Tine" in Great Vibes, "Share your photos", a QR code for `https://gallery.chinkhen.site`, and a small line with the URL.
- The QR code is generated **once** as a static SVG and committed. The page loads no QR library. Use error correction level M.
- Styles: `@page { margin: 10mm }`, and the page fits on one sheet in Chrome's print preview.

Steps:
- [ ] **Step 1:** Generate `qr.svg` with `npx qrcode -t svg -e M -o assets/qr.svg https://gallery.chinkhen.site` and build the page.
- [ ] **Step 2:** Print one sheet, or save it as PDF. Scan the printed QR with an iPhone camera and an Android camera; both open the gallery.
- [ ] **Step 3:** Commit.

### Task 13: Launch and dress rehearsal

**Files:** Modify `README.md` (Operations section). Remove `tools/spike-upload.html` from the deployed site.

Steps:
- [ ] **Step 1:** Run `npm test` and `npm run test:rules`. Everything passes.
- [ ] **Step 2:** Deploy the rules, push to `main`, and confirm the HTTPS site is live.
- [ ] **Step 3 (with Khen): dress rehearsal.** Set `ADMIN_OVERRIDE_UNTIL` so non-admin uploads work before the window opens. Then 2–3 phones (iPhone and Android) on a weak connection upload at the same time:
  - one 3-minute video
  - several 10-photo posts
  - one post where a file is skipped
  - Confirm that every file is in Drive at full size, every post shows in the feed, likes count correctly, and Hide works.
  - Afterward, delete the rehearsal posts in the Firebase console and the rehearsal files in Drive, then clear `ADMIN_OVERRIDE_UNTIL`.
- [ ] **Step 4:** Check the budget alert, and confirm the Firebase usage page shows about $0 after the rehearsal.
- [ ] **Step 5:** Commit and push. Give Khen the print link.
