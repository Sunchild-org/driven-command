# Driven Command

The operations command centre for **Driven Ecclesia**: one phone-first app for the whole year's events, the daily prayer rota, every team's tasks, and what each event taught us.

It replaces the Driven Operations Hub (`Sunchild-org/Operations`). The old Hub stays live until this one has proven itself, and its data can be imported (Settings → Backup and import).

## What's in it

| Section | What it does |
| --- | --- |
| **Today** | Problems flagged by directors (pinned), overdue, blocked and this week's tasks, the next event's checkpoint, today's prayer host and leads, and open fixes from past reviews. |
| **Year** | Every event for the year by month, with status (idea → approved → in prep → done → reviewed). Directors see everything except ideas. Copy a past year as a starting point. |
| **Events** | Each programme in three stages. **Before:** details, checklist (from its type's template, with due dates), tasks, team briefings. **During:** run sheet and Meet roles, series days, day log, attendance, issues. **After:** review with team notes, finance cross-check, printable report. |
| **Prayer** | Rota with one host, an optional moderator and any number of leads per session (a 30-minute prayer or a 6-hour one with 24 leads). Plan weeks at once, paste the prayer team's schedule, split time evenly, swap leads. |
| **Teams** | Directory with WhatsApp and call buttons, each team's tasks across all events, the reporting structure, and decision rights. |
| **Library** | Lessons pulled from every review, how each event type is run, and message templates. |
| **Settings** | Everything is editable: teams, people and access, structure, event types and checklists, formats, review areas, prayer time, attendance rule, leadership view, backups. |

### Who sees what

- **Owner and co-owners**: everything.
- **Directors / team leads**: their own and their team's tasks (mark done, flag a problem, add a note), approved events' basics and run order, the year plan, the prayer rota, and their team's post-event note. Never finance, reviews or other teams' tasks.
- **Technical lead**: a director who can also set the prayer host and headcount.
- **Leadership (CEC, Setman)**: read-only progress and reports, only while the owner switches it on.

All of this is enforced by `firestore.rules`, not just hidden in the screens.

### Deliberate choices

- The Google Meet link is never stored.
- Attendance keeps totals only (present, peak, source), never names. The Meet file importer merges repeat joins, flags likely duplicates and applies a minimum-minutes rule.
- WhatsApp messages are prepared with one tap (`wa.me` links); there's no messaging server.
- Works offline: changes save on the phone first and sync when the network returns.

## Demo mode

Until Firebase keys are pasted into `src/config.js`, the app runs in demo mode: sample data on the device only, with a switcher to view as owner, a director, the Technical lead or leadership. Add `?demo` to the URL to force demo mode later.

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
