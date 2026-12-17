# Guest Photo Gallery — Design

**Date:** 2026-12-17
**Site:** `gallery.chinkhen.site` (new GitHub repo, separate from the invitation at `wedding.chinkhen.site`)
**Wedding:** Khen & Tine, February 26, 2027

## Why

Khen and Tine want every photo and video their guests take at the wedding saved in one place, at full quality, so none of those memories are lost in guests' camera rolls. Guests should also have fun with it on the day: they see their own photos appear, browse everyone else's, and like them, the way they would on Instagram or Facebook.

Reference: a TikTok by @invitesbysp showing a "Share your photos" QR card on each table, a landing page with the couple's photo and a live photo count, a share sheet, a polaroid-style upload animation, a feed of guest posts with mosaics and hearts, and a swipeable full-size viewer.

## Goals

- A guest scans a printed QR code, lands on the gallery, and uploads photos or videos in under a minute, with no app and no login.
- Every original file is kept **byte-for-byte** (no recompression) in Khen's Google Drive.
- Guests can browse every post, open any photo full size, play videos, and like photos.
- Khen and Tine can hide anything inappropriate and download everything.

## Non-goals

- Comments on posts (captions only, written by the uploader).
- Guest accounts, profiles, or following.
- Editing photos (filters, cropping).
- Replacing the invitation site. This is its own site.

## Anti-goals (failure even if it "works")

- **An upload is lost without the guest knowing.** If something fails, the guest must see it and be able to retry.
- Guests are asked to install an app or create an account.
- Originals are compressed or resized anywhere along the way.
- A surprise bill.
- The page is slow to scroll on venue Wi-Fi because it loads full-size files.

## Guest flow

1. **QR card** on each table (printable page, 4 cards per A4/Letter sheet): K-T monogram, "Khen & Tine", "Share your photos", QR code pointing to `https://gallery.chinkhen.site`.
2. **Landing:** couple hero photo, names in script, date `02 · 26 · 27`, live "N photos collected" count, a large **Share photos** box, then the feed below.
3. **Share sheet:** Name (optional; shows as "A guest" if blank), message (optional, short), pick files (the phone's own menu offers Photo Library / Take Photo / Choose Files). Several photos and videos per post.
4. **Upload screen:** polaroid animation, "Wrapping your photos with love…", overall progress bar, "Photo 3 of 8 · please keep this page open". Per-file failure shows a Retry button. The post appears only after all of its files finish.
5. **"Thank you for sharing!"** and the guest is returned to the feed with their post at the top.
6. **Feed:** newest first. Each post shows name, time ago, caption, a mosaic of up to 4 thumbnails with "+N" on the last tile, and a heart count. Videos show a poster frame with a ▶ badge.
7. **Viewer:** tap any tile to open it. Swipe left and right within the post, double-tap or tap the heart to like, "Shared by Tita Marites · 1 of 4". Photos show the large display version, with an "Open original" link. Videos play in the viewer.

Text sketch:

```
┌─────────────────────┐   ┌─────────────────────┐
│   [couple photo]    │   │ Jerome (best man)   │
│     Khen & Tine     │   │ 2h ago · Finally! 🥂│
│     02 · 26 · 27    │   │ ┌──────┬──────┐     │
│ 📷 128 photos so far │   │ │      │      │     │
│ ┌─────────────────┐ │   │ ├──────┼──────┤     │
│ │ + Share photos  │ │   │ │      │  +4  │     │
│ └─────────────────┘ │   │ └──────┴──────┘ ❤ 22│
└─────────────────────┘   └─────────────────────┘
```

## Rules decided with Khen

- **Originals kept at full quality.** The feed shows compressed previews. Tapping opens a larger version.
- **Videos allowed, up to 3 minutes each.**
- **Posts go live immediately**, with no approval step. Admins can **Hide** a post or a single photo.
- **Likes:** one like per phone per photo, and tapping again removes it.
- **Download all** is for admins only.
- **Gallery window:** about one month after the wedding.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | Everything on Firebase (Storage for originals and previews, Firestore for posts and likes) | Simplest. Resumable uploads are built in. Estimated **$20–50** total, mostly from guests streaming videos and the one-time download of all originals. | Not chosen: costs money for something Khen already has storage for |
| B | Everything in Google Drive via Apps Script | Originals land in Drive, but there is no live feed or likes without a database, and Drive thumbnails are rate-limited when served to many phones | Rejected |
| C | Cloudinary free plan | 100 MB per video and about 25 GB total, so originals and 3-minute videos don't fit | Rejected |
| **D** | **Originals in Khen's Google Drive (Google One, 400 GB plan, ~228 GB free). Feed, likes, hide flags and small previews on Firebase.** | Effectively $0 (Blaze plan with a budget alert). Video playback and "download all" go through Drive, so there are no egress charges. More moving parts: an Apps Script relay starts each Drive upload. | **Chosen** |

## How it's built (approach D)

### Hosting
- New GitHub repo, served by GitHub Pages, with a `CNAME` file for `gallery.chinkhen.site` and a DNS `CNAME` record pointing `gallery` at the GitHub Pages host. This matches how `wedding.chinkhen.site` is served today.
- Static HTML, CSS and JS with no build step, the same as the invitation. Firebase JS SDK from the CDN (compat build, as the invitation uses).

### Firebase (a **new, separate project** just for the gallery, e.g. `chinkhen-gallery`)
- Khen's decision: the gallery has its own database, fully separate from the invitation's `khen-tine-wedding` project. The RSVP list and its rules are never touched. The invitation's rules treat any signed-in user as admin, so sharing a project with guest sign-ins would have exposed the RSVP list.
- **Firestore:** posts, media items, likes, hide flags, live photo count.
- **Firebase Storage:** previews only (a thumbnail of about 400 px and a display version of about 1600 px per photo, plus a poster frame per video). Expected total under 1 GB, within the free allowance.
- **Blaze plan is required** for Firebase Storage (Google's rule since Feb 2026). Khen adds a card and a **budget alert at $5**. Expected spend is $0.
- **Anonymous Auth** gives each phone a stable ID. It is used for likes (one per phone) and so security rules can require a signed-in client before writing. This is safe because the project is separate.
- **Admin login:** Google sign-in, with security rules that allow admin actions (hide/unhide, reading hidden items) only for an **allowlist of admin emails**: for now **only Khen's Google account** (Khen's decision; the address is entered during setup). Adding Tine later is a one-line change to the allowlist. Being signed in anonymously grants nothing beyond creating posts and likes.

### Google Drive (originals)
- A Drive folder **"Khen & Tine – Guest Photos"** in Khen's account. Each upload is named `YYYYMMDD-HHMMSS_<guest-name>_<original-filename>` so the folder sorts by time and shows who shared it.
- A **Google Apps Script web app**, deployed to run as Khen, does two things:
  1. `startUpload(name, mimeType, size)` creates a **resumable upload session** in the folder (with the Origin set to `https://gallery.chinkhen.site`) and returns the session URL. It refuses files over the size cap and refuses anything after the upload window closes.
  2. `finishUpload(fileId)` sets the file to "anyone with the link can view" so the viewer can show originals and play videos.
- The browser sends the file **directly to that Drive session URL in chunks**, so large videos never pass through Apps Script and can resume after a dropped connection. This is a known method, and it is the riskiest part of the design. **Build and test it first** with a real 3-minute 4K phone video on both an iPhone (Safari) and an Android (Chrome) before anything else.
- **Go/no-go and fallback (Khen's decision):** if the direct-to-Drive upload can't be made reliable in that test, switch originals to **Approach A**: Firebase Storage resumable uploads in the gallery project (roughly $20–50 total). Khen then copies the originals to Drive after the gallery closes. Everything else in this design stays the same, so keep the original-upload step behind one small module that can be swapped.

### Upload pipeline (in the guest's browser)
1. For each photo, the browser makes the thumbnail and display versions on a canvas and uploads them to Firebase Storage.
2. For each video, the browser checks its length (**reject over 3:00** with a friendly message), grabs a poster frame, and uploads it to Firebase Storage.
3. The original goes to Drive through the resumable session.
4. When every file in the post is done, the post document is written to Firestore, so it appears in everyone's feed live.

### Viewer sources
- **Photos:** the ~1600 px display version from Firebase Storage (fast and looks full size on a phone). "Open original" links to the Drive file.
- **Videos:** Drive's embedded player (`/file/d/<id>/preview`). Drive needs a few minutes to process a new video. Until then the viewer shows the poster with "Video is still processing. Check back in a few minutes."

### Admin page (`/admin.html`)
- Sign in with Google. Only allowlisted admin emails get access.
- Feed view with a **Hide / Unhide** toggle on each post and each photo. Hidden items vanish from guests' feeds immediately, but the originals stay in Drive.
- Totals: posts, photos, videos.
- **Download all:** a button that opens the Drive folder. Khen downloads it from Drive (Drive zips it) or syncs it with Google Drive for desktop.
- Shortcut to print the QR cards.

### Upload window
- Uploading opens **February 26, 2027, 00:00 (Philippine time)**. Admins can upload any time, for testing.
- Uploading closes **March 26, 2027, 23:59**. After that, the share box is replaced by "Thank you for sharing your memories with us", and the feed stays browsable until Khen takes the site down.
- Both dates are constants at the top of the script and are also enforced by Apps Script.

### Limits
- **Length is the real limit for videos: 3 minutes** (Khen's decision). The size cap is **2 GB per file**, high enough for a 3-minute 4K iPhone video; it exists only as a backstop. Up to **20 files per post**.
- If one file in a post keeps failing and the guest gives up on it, the files that did finish are still posted (builder's call, approved by default).
- iPhone HEIC photos: iOS usually converts them to JPEG when picked through the browser. Whatever file the browser hands over is what gets saved.

### Look
- Matches the invitation: dusty blue and gold, cream background, Cormorant Garamond with Great Vibes or Pinyon Script for names, and the K-T monogram (`assets/kt-monogram.svg` from the invitation repo).
- Hero photo: one of the invitation's existing couple photos, chosen by Khen.
- The layout is mobile-first. Desktop is a centered phone-width column.

## Abuse and safety

- The QR card and Apps Script URL are effectively public, so anyone could upload. Mitigations: size and count caps, the upload window, admin Hide, and Firestore rules that only allow creating posts and likes (no editing or deleting others' data) and only allow admins to set hide flags. Hidden posts and items are **blocked by the rules** from guest reads, not just filtered out in the page.
- Drive originals are shared "anyone with the link" and are not listed or searchable.

## Operations before the wedding

- Create the new Firebase project, turn on Blaze, and set a $5 budget alert (raise it if the Approach A fallback is used).
- Deploy the Apps Script and authorize it as Khen.
- Add the `gallery` DNS record and turn on HTTPS in GitHub Pages.
- **Dress rehearsal:** two or three people on different phones (iPhone and Android) upload at the same time over a weak connection, including one 3-minute video, and confirm everything lands in Drive and shows in the feed.
- Print the QR cards.

## Left to the builder

- File and module structure, CSS details, and animations (the polaroid upload animation follows the reference).
- Exact Firestore document shapes and security rules, within the rules above.
- Preview sizes and JPEG quality, within the ~400 px and ~1600 px targets.
- How the feed paginates (for example, load 20 posts and then more on scroll).
