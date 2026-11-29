# Setting up Driven Command

About 15 minutes, and all of it works from a phone browser. If a Firebase page is cramped, switch the browser to "Desktop site".

## 1. Create the Firebase project

1. Open **console.firebase.google.com** and sign in with the Google account that should own the app.
2. Tap **Create a project**. Name it `driven-command`. Google Analytics is not needed.
3. In the project, open **Build → Authentication → Get started → Sign-in method → Google → Enable**. Pick a support email and **Save**.
4. Still in Authentication, open **Settings → Authorized domains → Add domain** and add `sunchild-org.github.io`.
5. Open **Build → Firestore Database → Create database**. Choose a location close to Nigeria (for example `europe-west1`), start in **production mode**.
6. In Firestore, open the **Rules** tab, replace everything with the contents of `firestore.rules` from this repository, and tap **Publish**.

## 2. Get the web keys

1. Tap the gear icon → **Project settings** → scroll to **Your apps** → the `</>` (Web) icon.
2. Name it `Driven Command` (no hosting needed) and **Register app**.
3. Copy the `firebaseConfig` block (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId) and paste it into `src/config.js`, replacing the `PASTE_` values. These keys aren't secret; the rules protect the data.

## 3. Publish

The site is served by GitHub Pages from the `gh-pages` branch. In the repository: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `gh-pages` / root → Save**. The app appears at `https://sunchild-org.github.io/driven-command/`.

After changing `src/config.js`, rebuild and redeploy:

```
npm install && npm run build
# publish the dist/ folder to the gh-pages branch (or ask Claude to redeploy)
```

## 4. First sign-in

1. Open the app and **Sign in with Google**.
2. You'll be offered **Claim as owner**. This only works once, for the first person, so do it yourself first.
3. Go to **More → Settings → Teams** and fill in each team's director, assistant, WhatsApp number and Gmail.
4. Go to **Settings → People and access** and tap **Give access to team contacts**, or add people one by one. For December testing, add only the directors you've picked.
5. Optional: **Settings → Backup and import → Import from the old Operations Hub** with a backup exported from the old Hub.

## Whenever the rules change

`firestore.rules` is part of the app. After an update that changes it (for example the unavailable dates), open **Firestore Database → Rules**, paste the new file and **Publish**.

## Testing the rules (optional, needs a computer with Java)

```
npm i -D firebase-tools @firebase/rules-unit-testing
npx firebase emulators:exec --only firestore "node tests/rules.test.mjs"
```
