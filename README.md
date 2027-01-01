# Driven Command

The operations command centre for **Driven Ecclesia**: one phone-first app for the whole year's events, the daily prayer rota, every team's tasks, and what each event taught us.

It replaces the Driven Operations Hub (`Sunchild-org/Operations`). The old Hub stays live until this one has proven itself, and its data can be imported (Settings → Backup and import).

## What's in it

| Section | What it does |
| --- | --- |
| **Today** | A four-number strip, then **Needs you**: flagged and overdue tasks, each with a WhatsApp nudge and a tick. Below it: the next event's countdown and checkpoint, today's prayer host and leads, this week's tasks and open fixes from past reviews. |
| **Year** | Every event for the year by month, with status (idea → approved → in prep → done → reviewed). Directors see everything except ideas. Copy a past year as a starting point. |
| **Events** | Each programme in three stages. **Before:** details, checklist (from its type's template, with due dates), tasks, team briefings. **During:** **Live mode** (the run order as a clock with Now, Up next, a running-behind warning, and quick issue and headcount buttons), plan and Meet roles, series days, day log, attendance, issues. **After:** review with team notes, finance cross-check, printable report. |
| **Prayer** | A seven-day grid (gaps in red, a dot where a lead is unavailable) and a timeline for the chosen day, showing any time nobody covers. Leads mark dates they can't serve. Rota with one host, an optional moderator and any number of leads per session (a 30-minute prayer or a 6-hour one with 24 leads). Plan weeks at once, paste the prayer team's schedule, split time evenly, swap leads. |
| **All tasks** (More) | Every task in one place for the owner, co-owner and Setman (read only): open, needs you, not seen yet, done in the last 90 days; by person, team or event; search; Send all on WhatsApp; add a task. Shows the latest note, "Not seen yet", and "Not in anyone's app yet" when the person has no access. |
| **Teams** | Directory with WhatsApp and call buttons, each team's tasks across all events, the reporting structure, and decision rights. |
| **Library** | Lessons pulled from every review, how each event type is run, and message templates. |
| **Settings** | Everything is editable: teams, people and access, structure, event types and checklists, formats, review areas, prayer time, attendance rule, backups. |

### Look of the app

Two looks, **Midnight** (dark) and **Daybreak** (light). More → Account → Look of the app: **Auto** (Midnight from 6pm to 7am, Daybreak by day), Always Midnight, or Always Daybreak. The choice is saved on each person's own phone.

### Who sees what

- **Owner and co-owners**: everything.
- **Directors / team leads**: their own and their team's tasks (mark done, flag a problem, add a note), approved events' basics and run order, the year plan, the prayer rota, the dates they cannot serve, and their team's post-event note. Never finance, reviews or other teams' tasks.
- **Technical lead**: a director who can also set the prayer host and headcount.
- **Setman** (stored as the `leadership` role): everything a director has (My tasks, prayer slots, unavailable dates, session notices) plus an always-on read-only Overview of events, progress and reports. Never finance, and never edits events.

All of this is enforced by `firestore.rules`, not just hidden in the screens.

### Deliberate choices

- The Google Meet link is never stored.
- Attendance keeps totals only (present, peak, source), never names. The Meet file importer merges repeat joins, flags likely duplicates and applies a minimum-minutes rule.
- WhatsApp messages are prepared with one tap (`wa.me` links); there's no messaging server.
- Works offline: changes save on the phone first and sync when the network returns.

## Guides

The `docs/` folder holds two PDFs: the full **User Guide** (Part 1 for the Operations Director, Part 2 for directors) and a 5-page **Director Guide** for testers.

## Added since the first version

- **Phone alerts (web push), free**: everyone taps "Turn on" on the alerts card once per phone (iPhone: add to Home Screen first). The robot (`robot/`) sends them through Firebase Cloud Messaging every 5 minutes: leads are asked to confirm on the morning of their session, nudged once if they have not, and alerted 1 hour and 10 minutes before their own turn; hosts are told when to open the call; the owner, co-owner and Technical lead hear only when something is wrong (not confirmed 2 hours before, no host, can't make it); covers, changes and a Sunday weekly preview too. Quiet hours 11pm to 6am. People shows who has alerts on. Rules: `robot/alerts.js`; phone side: `src/lib/push.js`, `src/views/alerts.jsx`, `public/sw.js`. **Without data:** the robot adds each session to the person's Google Calendar about 12 hours before, and Google Calendar reminds them if they have turned reminders on (steps on the Alerts page).
- **Plan for several-day events:** a *usual day*, *special days* (for example a Prayerthon) that replace it on one date only, and a *Leaders* grid with a "same leader on every day" fill. Directors see the day-by-day plan with their own items marked.
- **Live mode fills the Day log** with real start and end times as you tap, plus a "Led by someone else" button.
- **Today**: a Live card on event days, a "Then:" line, and a warning when someone on the prayer rota is unavailable. Directors get a "happening today" card.
- **Opens with no signal**: a service worker (`public/sw.js`) keeps the app's files on the phone. Bump `CACHE` in it if you ever need to force a clean reload.
- **Cover for a session**: when a leader taps "Can't make it", only the owner sees it at first. From one hour before the session, every director and Setman gets a banner with "I'll take it"; the first tap becomes the leader (saved as `covers` on the event or prayer session, and the person who could not make it is told) and the owner can undo it. Needs the updated `firestore.rules` published.
- **Owner reminders**: the owner is prompted to message each leader 12 hours, 3 hours and 1 hour before their session.
- **Ending a programme**: "End programme now" works at any point (items that did not run are marked Skipped, with no made-up times); "Undo end" reopens it and keeps real start times; if nobody taps End, the day counts as finished 30 minutes after its expected end (later if it is running late), with "Keep it live" for when it is still going.
- **Prayer rota in bulk**: Plan sessions reads a schedule written by date ("1 Dec Nifemi" / "1. Nifemi"); turns follow the date, so a date already on the rota never shifts the names after it. **Select** picks sessions by date range or weekday to change time, host, title or note, or delete them (`src/lib/rota.js`, `tests/rota.test.mjs`, `tests/rota-ui.py`).
- **Your sessions**: directors, Setman and the owner see everything they lead or host in the next 14 days, in events and prayer.
- **Repeating tasks**: weekly, every 2 weeks or monthly. When one is done, the owner's or co-owner's phone makes the next copy (directors cannot create tasks); its id is fixed so it is never made twice (`nextRepeat` in `src/lib/tasksync.js`, `tests/repeat.test.mjs`).
- **Clean-ups**: removing a team keeps its tasks (with no team) and takes the team off people; deleting an event keeps its prayer sessions on the rota, unlinked, and removes its team notes; copying a year twice skips events already there. Today warns about anyone leading in the next 14 days (event or prayer) who is unavailable, and every warning opens the session (`tests/layout-fixes.py`).
- **Tasks follow through**: a fix in the issues log can be given as a task ("Give this fix as a task"). When a task made from a checklist item or a fix is finished, the owner's phone ticks the item or marks the fix in place once (`src/lib/tasksync.js`, tested in `tests/tasksync.test.mjs`).
- **Lighter loading**: Today, Teams and Overview read only open or recent tasks and recent events.
- **Old Hub import** turns a several-day event's sessions into a usual day, special days and leaders.
- **Day titles** (type "Prayerthon" for any day), **end times** per session, and **Started on time / Set start time** in Live mode.
- **Adjust today** in Live mode: move sessions up or down, push the remaining times, edit, remove or add, for today only. The Day log keeps the plan's planned times and records the real ones.
- **One Live card for everyone** (owner, directors, leadership): red LIVE badge, running item, next item with countdown, "running N min behind". Calm before the event and after it.
- **Directors see live changes** through a small `board` on the published event (order, leaders, start times). No private data is shared.
- **Night programmes** stay live until 4am unless you tap End programme.
- Tests: `tests/phone-qa.py` (phone checks), `tests/live-states.py` (times of day, night programmes), `tests/live-share.py` (director sees the owner's changes).

## Demo mode

Until Firebase keys are pasted into `src/config.js`, the app runs in demo mode: sample data on the device only, with a switcher to view as owner, a director, the Technical lead or Setman. Add `?demo` to the URL to force demo mode later.

## Setup

See [SETUP.md](SETUP.md).

## Development

```
npm install
npm run dev      # local server
npm run build    # production build in dist/
```

Preact + Vite, Firebase Auth (Google) and Firestore with offline cache. Code layout:

- `src/lib/` — data layer (`db.js`, Firestore or local demo engine), model (`model.js`), defaults, attendance cleaning, backup and old-Hub import
- `src/views/` — one file per section
- `firestore.rules` — access rules; `tests/rules.test.mjs` tests them against the emulator
