// Gallery settings. Values marked TODO are filled in during setup (see README).

// Firebase web config for the separate `chinkhen-gallery` project
// (never the invitation's khen-tine-wedding project).
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCP3EEq0mgUK1BRH6xvgDDfiW222QZ02lw",
  authDomain: "chinkhen-gallery.firebaseapp.com",
  projectId: "chinkhen-gallery",
  storageBucket: "chinkhen-gallery.firebasestorage.app",
  messagingSenderId: "1097815463545",
  appId: "1:1097815463545:web:7776f1ff43fd47c71a26a8"
};

// Google Apps Script web app URL (Task 2 setup).
export const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxb8PD4CDDimzIAP4ItofY8pNgm8eVwnKA6DCRTit05E0lWyAX79IdTYLPGrBOlmrDCDg/exec';

// Drive folder "Khen & Tine – Guest Photos" (for the admin Download all link).
export const DRIVE_FOLDER_ID = '11tolsWenSKQjREcLdcSWz8DMkGlNoxb1';

// Only Khen for now. Must match the list in firestore.rules.
export const ADMIN_EMAILS = ['thekhenzie@gmail.com'];

export const UPLOAD_OPENS = new Date('2027-02-26T00:00:00+08:00');
export const UPLOAD_CLOSES = new Date('2027-03-26T23:59:59+08:00');

export const LIMITS = Object.freeze({
  maxVideoSec: 180,
  maxBytes: 2 * 1024 ** 3,
  maxFiles: 20,
  maxName: 40,
  maxCaption: 280,
});
