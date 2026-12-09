// Paste your Firebase web app keys here (Firebase console > Project settings > Your apps > Web app > SDK setup and configuration).
// These keys are not secret: access is controlled by Google sign-in and the rules in firestore.rules.
// While apiKey still says PASTE_ the app runs in DEMO MODE: everything is saved on this device only.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAwW5Ywo5QZ_MwCQFPILqLe1jwiDvhdwNA',
  authDomain: 'driven-command.firebaseapp.com',
  projectId: 'driven-command',
  storageBucket: 'driven-command.firebasestorage.app',
  messagingSenderId: '1018994622588',
  appId: '1:1018994622588:web:674467f9507e2cdff449f9'
};

export const DEMO = /PASTE_/.test(FIREBASE_CONFIG.apiKey) || new URLSearchParams(location.search).has('demo');

// Phone alerts: leave empty to use Firebase's built-in key. To use your own, paste the
// "Web Push certificate" key pair from Firebase console > Project settings > Cloud Messaging.
export const VAPID_KEY = '';
