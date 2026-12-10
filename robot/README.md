# The robot (calendar invites and phone alerts)

A small free script that runs in Google Apps Script every 5 minutes. It does two jobs:

1. **Calendar invites.** It puts each leader's session on a calendar called "Driven sessions" on the account that runs it, and sends them a Google Calendar invite when their session is 12 hours away. When the plan changes, the invite moves; when someone covers a session, the old person's invite is cancelled and the new person is invited.
2. **Phone alerts.** It sends web push alerts through Firebase Cloud Messaging (free) to every phone where someone tapped "Turn on" on the alerts card. The rules for who gets what, and when, are at the top of `robot/alerts.js`.

It never sends emails.

## What it reads and writes
- Reads: `settings/main`, `members`, `programmes` (published only), `prayers`, `confirmations`, `pushTokens`. Settings, people and events are re-read every 15 minutes; the rota, the "I'm ready" answers and the phones every run.
- Writes: Google Calendar events on "Driven sessions" (tagged `dckey`), and phone alerts. **It changes nothing in Firebase.** What it has already sent is kept in its own Script Properties (keys starting `a:`, `t:`, `x:`, `snap:`).
- People without an email in People or Teams, and guest names, are skipped; the test run and the People page list them.

## Which events get alerts

Only events whose status is **Approved or later**. For those:

- Leads named on a run-order item that has a time get the same alerts as rota leads.
- Everyone gets a 7pm alert the evening before the first day (with the team call time for physical events).
- Physical events with a **Team call time** (event Details): everyone is reminded 1 hour before it.
- Otherwise everyone is reminded 30 minutes before the first timed item.
- Owners get a 9am reminder two days before if checklist items are still open.

## Task alerts

To the person on the task, or everyone with access in its team:

- A new task, straight away (a task made late at night waits until 6am).
- Not opened after 24 hours: one reminder.
- 8am on the due day, and 9am the day after if it is still not done.

Owners hear straight away when someone raises a problem on a task.

## Digests

- 7am daily brief. Owners: the whole day (sessions, people not yet confirmed, missing hosts, events, tasks, open problems) plus their own sessions. Everyone else: only their own sessions and tasks. Nobody gets an empty brief.
- Monday 8am: Setman gets the week ahead.
- Saturday 5pm: everyone who led or hosted a session this week gets a thank-you.

## Setup (once)
1. **The key.** Google Cloud console (console.cloud.google.com), project `driven-command`. IAM & Admin, Service Accounts, Create service account ("calendar-robot"). Give it the role **Cloud Datastore Viewer**. Open it, Keys tab, Add key, Create new key, JSON. A file downloads. Treat it like a password.
2. **Permission to send alerts.** IAM & Admin, IAM, find the robot's email (…@driven-command.iam.gserviceaccount.com), tap the pencil, Add another role: **Firebase Cloud Messaging API Admin**. Save. This role can only send alerts; it cannot read or change any data.
3. **Cloud Messaging switched on.** Firebase console, Project settings, Cloud Messaging tab: "Firebase Cloud Messaging API (V1)" should say Enabled. If not, use its menu to enable it.
4. **The script.** Signed in as your own Gmail, open script.google.com, New project. Project Settings, tick "Show appsscript.json manifest file in editor". Replace `appsscript.json` with `robot/dist/appsscript.json` and `Code.gs` with `robot/dist/Code.gs`.
5. **The key in the script.** Project Settings, Script properties, Add: name `SERVICE_ACCOUNT`, value = the whole text of the downloaded JSON file. Then delete the downloaded file.
6. **Test run.** Pick `testRun`, Run, approve the permissions, then read the Execution log. It shows what it would send. Nothing is sent.
7. **Start.** Run `startRobot`. It checks every 5 minutes. Run `stopRobot` to switch it off at any time.

## Updating an existing robot
Replace the whole `Code.gs` with the new `robot/dist/Code.gs`, Save, then run `startRobot` once (it replaces the old trigger). `resetAlerts` clears its memory of sent alerts if you ever need a fresh start; your key and on/off switch are kept.

## Changing the code
Edit `robot/core.js`, `robot/alerts.js` or `robot/glue.js`, run `node robot/build.mjs`, paste the new `robot/dist/Code.gs`.
Tests: `node tests/robot.test.mjs`, `TZ=Africa/Lagos node tests/alerts.test.mjs`, `TZ=Africa/Lagos node tests/robot-push.test.mjs`.

## Limits (free Gmail)
Script running time for triggers: 90 minutes a day; a run takes a few seconds (288 runs a day). Web requests: 20,000 a day; a quiet run uses about 6. Calendar events created: 5,000 a day; at most 40 changes per run. Phone alerts: at most 150 per run, and Firebase Cloud Messaging itself is free. Firestore reads stay well inside the free 50,000 a day.
