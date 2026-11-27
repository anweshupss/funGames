// ─────────────────────────────────────────────────────────────────────────────
//  Online play settings
//
//  Paste the config of your Firebase web app here (Firebase console →
//  Project settings → General → Your apps → SDK setup and configuration → Config).
//  Make sure `databaseURL` is filled in: copy it from the Realtime Database page
//  if the snippet doesn't include it.
//
//  While apiKey still says PASTE_YOUR_API_KEY, the app runs in demo mode
//  (rooms live on this device only — handy for testing in two browser tabs).
// ─────────────────────────────────────────────────────────────────────────────

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyARcXzvL2Ayf-Z2yWFOX3MaevLkw4WgWYw',
  authDomain: 'aniee-s-game-night.firebaseapp.com',
  databaseURL: 'https://aniee-s-game-night-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'aniee-s-game-night',
  storageBucket: 'aniee-s-game-night.firebasestorage.app',
  messagingSenderId: '501865467778',
  appId: '1:501865467778:web:d44adb85a495ea1e92899b',
};

// Firebase JS SDK version loaded from Google's CDN.
export const FIREBASE_SDK_VERSION = '13.4.0';

export const APP_NAME = 'Game Night';
