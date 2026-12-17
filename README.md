# Khen & Tine · Guest Gallery

`https://gallery.chinkhen.site`. Guests scan the table QR code, upload photos and videos, and browse and like everyone's posts. The original files are saved at full quality in Khen's Google Drive.

- Design: `docs/superpowers/specs/2026-12-17-guest-gallery-design.md`
- Build plan: `docs/superpowers/plans/2026-12-17-guest-gallery.md`

## Developing

Tools needed: Node 22+ and Java 25 (for the Firebase emulator).

If `node --version` shows an old version because of nvm, put `C:\Program Files\nodejs` first on your PATH, or run `nvm use` for a 22+ version.

```bash
npm install
npm test            # unit tests
npm run test:rules  # security-rules and data tests (Firebase emulator)
npm run serve       # http://localhost:8080
```

## One-time setup (Khen)

### 1. Firebase project (separate from the invitation)
1. Go to https://console.firebase.google.com and choose **Add project**. Name it `chinkhen-gallery`. Turn Google Analytics off.
2. Under **Upgrade**, choose the **Blaze** plan and add a card. Then in Google Cloud Billing, open **Budgets & alerts**, create a budget of **$5**, and add email alerts.
3. Under **Build → Firestore Database**, create the database in production mode, region `asia-southeast1` (Singapore).
4. Under **Build → Storage**, get started using the same region.
5. Under **Build → Authentication → Sign-in method**, enable **Anonymous** and **Google**. Under **Settings → Authorized domains**, add `gallery.chinkhen.site`.
6. Under **Project settings → Your apps**, add a **Web app** (name: gallery). Copy the config values into `js/config.js`.
7. Tell Claude which Google account email is the admin. It goes into `js/config.js` and `firestore.rules`.

### 2. GitHub Pages and domain
1. `gh repo create chinkhen-gallery --public --source . --push`
2. In the repo, open **Settings → Pages** and choose **Deploy from a branch** with `main` / root. Set the custom domain to `gallery.chinkhen.site`.
3. At your domain registrar, add a DNS record: **CNAME**, host `gallery`, value `<your-github-username>.github.io`.
4. Once the certificate is ready, tick **Enforce HTTPS**.

### 3. Google Drive and the upload script
1. In Google Drive, create a folder named **Khen & Tine – Guest Photos**. Open it and copy the ID from the URL (the part after `/folders/`).
2. Go to https://script.google.com and create a **New project** named "Gallery uploads".
3. Replace `Code.gs` with `apps-script/Code.gs`. Add a script file `lib` with the contents of `apps-script/lib.gs`. Then under **Project Settings**, tick "Show appsscript.json" and paste `apps-script/appsscript.json`.
4. Under **Project Settings → Script properties**, add `FOLDER_ID` = the folder ID.
5. Choose **Deploy → New deployment → Web app**, with **Execute as: Me** and **Who has access: Anyone**. Authorize it when asked.
6. Copy the web app URL into `APPS_SCRIPT_URL` in `js/config.js`, and the folder ID into `DRIVE_FOLDER_ID`.
7. **When `Code.gs` or `lib.gs` change later:** paste the new files, then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. Editing the existing deployment keeps the same URL.
8. Leave the `ADMIN_OVERRIDE_UNTIL` script property **unset**. The **Album status** switch on the admin page opens both the album and Drive uploads.

### 4. Security rules and indexes (needs `npx firebase login` once)
```
npx firebase deploy --only firestore:rules,firestore:indexes,storage --project chinkhen-gallery
```
Run it again whenever `firestore.rules`, `storage.rules` or `firestore.indexes.json` change. The feed index takes a few minutes to build the first time.

## Dress rehearsal (a week or two before the wedding)
1. Open `https://gallery.chinkhen.site/admin.html`, sign in, and set **Album status** to **Open now**.
2. On an iPhone and an Android phone, scan a printed QR card. Post a few photos and a 2–3 minute video with your name and a message.
3. On one phone, turn Wi-Fi and data off for 3–4 minutes in the middle of the video, then turn them back on. The upload should pick up where it stopped.
4. Check the Drive folder: every original is there at full size.
5. On the admin page, hide one photo, then one post. Both disappear from the guest page. Unhide them.
6. Set **Album status** back to **Wedding dates** (or **Hidden**). The guest page goes back to "You can share photos here on the wedding day."
7. Delete the test files from Drive, and hide or keep the test posts.
