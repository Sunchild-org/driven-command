# Calendar robot

A small free script that runs in Google Apps Script. Every 10 minutes it reads the plan from Driven Command and puts each leader's session on a calendar called "Driven sessions" on the account that runs it, and sends them a Google Calendar invite when their session is 12 hours away. (Leaders who want it earlier use the "Add to calendar" button in the app.) When the plan changes, the invite moves; when someone covers a session, the old person's invite is cancelled and the new person is invited.

It never sends reminder emails. Alerts are whatever each person's calendar app does for an invite.

## What it reads and writes
- Reads (read-only key): `settings/main`, `members`, `programmes` (published only), `prayers`.
- Writes: only Google Calendar events, on a calendar named "Driven sessions" on the account that runs it (tagged `dckey`). Google may add a Meet link to them; turn that off in Google Calendar settings (Event settings). It touches nothing in Firebase.
- People without an email in Teams, and guest names, are skipped (the test run lists them).

## Setup (once)
1. **Read-only key.** Google Cloud console (console.cloud.google.com), pick project `driven-command`. IAM & Admin, Service Accounts, Create service account ("calendar-robot"). Give it the role **Cloud Datastore Viewer** only. Open it, Keys tab, Add key, Create new key, JSON. A file downloads. Treat it like a password.
2. **The script.** Signed in as the Driven Gmail, open script.google.com, New project. Project Settings, tick "Show appsscript.json manifest file in editor". Replace `appsscript.json` with `robot/dist/appsscript.json` and `Code.gs` with `robot/dist/Code.gs`.
3. **The key.** Project Settings, Script properties, Add: name `SERVICE_ACCOUNT`, value = the whole text of the downloaded JSON file. Then delete the downloaded file.
4. **Test run.** Pick `testRun`, Run, approve the permissions ("Advanced", "Go to project" is normal for your own script), then read the Execution log. It shows what it would send. Nothing is sent.
5. **Start.** If the test run looks right, run `startRobot`. Run `stopRobot` to switch it off at any time.

## Changing the code
Edit `robot/core.js` or `robot/glue.js`, run `node robot/build.mjs`, paste the new `robot/dist/Code.gs`. Tests: `node tests/robot.test.mjs`.

## Limits (free Gmail)
Calendar events created: 5,000 a day. The robot makes at most 40 changes per run. Script running time: 90 minutes a day; a run takes seconds.
