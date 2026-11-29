// Paste your Firebase web app keys here (Firebase console > Project settings > Your apps > Web app > SDK setup and configuration).
// These keys are not secret: access is controlled by Google sign-in and the rules in firestore.rules.
// While apiKey still says PASTE_ the app runs in DEMO MODE: everything is saved on this device only.
export const FIREBASE_CONFIG = {
  apiKey: 'PASTE_API_KEY',
  authDomain: 'PASTE_PROJECT_ID.firebaseapp.com',
  projectId: 'PASTE_PROJECT_ID',
  storageBucket: 'PASTE_PROJECT_ID.appspot.com',
  messagingSenderId: '',
  appId: ''
};

export const DEMO = /PASTE_/.test(FIREBASE_CONFIG.apiKey) || new URLSearchParams(location.search).has('demo');
