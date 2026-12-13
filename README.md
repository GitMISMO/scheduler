# Scheduler

Finds a meeting time with people inside and outside MISMO. It proposes times from the team's Outlook
availability, collects who can make which time, has Claude draft the emails, and reminds the organizer
to follow up with anyone who hasn't answered.
Live at **https://resources.mismo.org/scheduler/**, behind the shared resources.mismo.org sign-in.

This repository is **public** and holds **no records**, only the pages. Requests live in the **private**
repository `GitMISMO/scheduler-data` and are read and saved through the save relay under the project key
`scheduler`. No token, key or record is ever kept here.

| File | What it is |
|---|---|
| `index.html` | The staff tool's shell: sign-in gate (`requireAccess('scheduler')`), page layout, and the three files below. |
| `scheduler.js` | The staff tool itself: Dashboard, requests, Statistics, Help, saving through the relay. |
| `scheduler.css` | Its styles (light and dark). |
| `rail.js` | The left rail, search and theme button. |
| `respond.html` | The page an outside guest opens from their email to mark which times work. No sign-in. |

Opened anywhere other than resources.mismo.org, or with `?preview=1`, both pages run as a **preview** with
sample data and save nothing.

## Where things live

| What | Where |
|---|---|
| Requests | `scheduler-data/data/requests.json`, shaped `{docs:{<id>:{…}}}`. One file. Each save sends the sha it read, and a 409 is re-applied on top. |
| The team list | **Read only**, from Team HQ: `team-hq/data/people`, when the page opens. |
| Outlook availability | `scheduler-data/data/availability.json`: free/busy only (one 30-minute slot string per person for 21 days, for staff and the two Zoom rooms, info@ and membership@), written every 30 minutes by the Power Automate flow "Scheduler - Team Availability" through the save relay. Older than 6 hours, no new times are offered. |
| Team HQ reminders | **Written to Team HQ** as one task per request (`team-hq/data/tasks`, id `sched-<request id>`) on the organizer's board: "Approve a time: <meeting>", "Needs a look: <meeting>", or "Follow up: <meeting>" due on the follow-up date. It is set to Done when everyone has answered, the meeting is booked or it is cancelled, so the reminder is on the right board on the right day whether or not anyone opens the Scheduler. The page writes only its own `sched-` tasks, when someone saves a request. |
| Drafting emails | The relay's Ask route (`POST /scheduler/ask`). Needs `"ask": true` on the project. Without it, the page falls back to standard wording. |
| Emailed requests (Incoming tab) | `scheduler-data/data/inbox.json`. A Power Automate flow on scheduling@mismo.org adds each new email through `POST /scheduler/inbox/add` (flow key; it can only add). Staff mark each one *started* (linked to a request) or *set aside*. |
| Automatic scheduling | The **Scheduler Robot** in `scheduler-data` (`robot/`, run by GitHub Actions) acknowledges each emailed request, books from the times the person offered when it can, otherwise sends the poll (the person who asked gets one Poll Sent email listing who it went to), keeps the poll current, reminds, and books. Its working notes live in each request's `robot` field, which this page never overwrites except through **Take Over** / **Hand Back**. See `scheduler-data/robot/README.md`. |
| Sending email | Everything goes out from scheduling@mismo.org through the Power Automate flow "Scheduler - Send Emails", called by the robot. A poll sent by hand from this page is written to `data/outbox.json`; the robot sends it on its next run. |
| Outside guests' answers | Two no-sign-in relay routes, `POST /scheduler/poll/view` and `/poll/answer`; each saves only that guest's answer. A guest whose network blocks the poll page can send back a Times Form (PDF) instead, which the robot reads. If the routes stop answering, it's a line on System Health and staff can enter answers by hand. |

A person needs **Scheduler** access (Edit or View) in People & Access. To see Outlook availability and get
the Team HQ reminders, they also need **Team HQ** access, which every staff member already has. Without it
the Scheduler still works; it just can't show availability or write the reminder.

## A guest's link

`respond.html#r=<request id>&g=<guest id>.<code>`. The code is 24 random characters made in the staff
member's browser, stored only in the private data repository. It sits after the `#`, so it is never sent
in an address a server logs or passed on as a referrer. The relay compares it in constant time and returns
only what that one guest needs. It never returns other guests, the MISMO attendees, the original email or
the log.

## Updating

Before uploading a new copy of a page, download the current one from GitHub first and make your changes to
that copy. Uploading an older copy silently undoes everything that changed since.

The browser's Back button is the shared `/assets/back.js` (CN-033), loaded in `index.html` right after
session.js; never copy it here. It follows the left-menu button (and Help, `data-back-page="help"`) carrying
`aria-current`, and first closes what `scheduler.js` registers with `MismoBack.layer`: the right-hand panel,
then a dialog. The page adds no history steps of its own and doesn't change the address; a `#r=<id>` link
from an email or a Team HQ task still opens that request.

Before uploading, run the page checks: `npm install` once, then `npm test` (`tests/run.js`, a headless
browser on the preview's sample data, with `/assets/back.js` read from the live copy). `npm run test:dates`
runs them again with the page's clock on Nov 30 and on New Year's Eve (CN-290), so no check depends on today's date;
never write a check that assumes today's date, month or year (fix the clock with `opts.clock`, or build dates from it).

**Accessibility scan (CN-499, sched-a11y).** `npm test` also scans every page (Dashboard, Statistics, System Health, Help, in light and dark, and `respond.html`) with axe (`@axe-core/playwright`, WCAG 2.1 A and AA: labels, contrast, names, keyboard use) and fails on any problem. If a problem truly can't be fixed yet, list its rule in `A11Y_ACCEPTED` in `tests/run.js` with the reason; it starts empty. New text colors must keep 4.5:1 contrast (`--ink-3` and `--warn` were darkened for this).

**Page errors (CN-499, sched-errs).** An uncaught error or unhandled promise rejection on a signed-in page is written (message, file and line, which tab, how many times; never a name, email or request text) to `scheduler-data/data/page-errors.json` through the relay's `/data/page-errors`, at most once every 5 minutes (`reportPageError` in `scheduler.js`). The robot reads it and a Page Errors check goes amber when there is one in the last day, so it is in `health-report.json` for the Failure Watcher (key `pageErrors`). Preview pages report nothing.

**Going live: Checks and Publish (CN-234).** Every change pushed to `main` runs `.github/workflows/checks.yml`:
it runs `npm test` first and puts the page live at resources.mismo.org/scheduler/ only if every check passes
(GitHub Pages' source is GitHub Actions, not the branch). A change that fails a check is not published and the
live page stays as it was; fix it and push again. A pull request runs the checks without publishing. To roll
back, revert the change on `main` (or run Checks and Publish by hand from an earlier commit).

**Page safety list (CN-234).** `index.html` and `respond.html` each start with a Content-Security-Policy that
names the only places the page may load code from (this site) or send data to (this site and the save relay),
so an injected script can't run from anywhere else or send records away. Fonts come from Google Fonts. If a
change starts using a new address, add it to both lists in the same change; `npm test` fails if a list is
missing, sends data anywhere else, or blocks something the pages use.

The masthead is Certification Management's, to the pixel (CN-053): a 68px bar (62px on a phone) set by `--hq-h` in `scheduler.css`. The left menu, the right-hand panel and anything that scrolls under the bar all use `--hq-h`, so never write the bar height as a number. The December hat is the shared `/assets/holiday.js` that session.js loads; don't add one here.

**GitHub's hourly limit (CN-117).** Every app shares the relay's one GitHub account (5,000 calls an hour). The page re-reads `requests` and `inbox` every 2 minutes (3 after 5 minutes without a click or key), `health` every 15, the archive every 30, `availability` at most every 15 and `outbox-sent` at most every 2 when a request's Emails panel opens; nothing while the tab is hidden, with one catch-up read when it shows. A rate-limit answer (HTTP 429 other than the guest routes' `TOO_MANY`, `RATE_LIMITED`, or "rate limit exceeded") pauses every `/data/` call for 5 minutes or until the reset time given (`RL` in `scheduler.js`); saves, Incoming changes, a hand-sent poll and Team HQ reminders are kept and sent after it. `respond.html` does the same for a guest's answer. Never shorten these timings.

**Background problems go on System Health, never a pop-up (CN-120).** A toast, banner or notice on the working pages is only ever about the person's own action (their save is kept and will retry, they're offline, they lack access), worded calmly and never naming GitHub, the relay, a flow, a job or a feed. Anything the page notices in the background (GitHub's hourly limit, the guest-link routes not answering, Team HQ's staff list or reminders failing, the requests file too full) is a line on System Health through `pageIssue(key, 'warn'|'down', msg)`, with since when and what fixes it (`H_FIX`). The System Health dot in the left menu shows only for Jonna (`isJonna()`). Raw error text from the robot or a flow is never shown on a request.

Storage keys are `tools:scheduler:<name>`. The page never calls `localStorage.clear()`.

When `scheduler.js`, `scheduler.css` or `rail.js` change, bump the `?v=` stamp on their tags in `index.html` and upload it too, so browsers pick up the new copy. The full developer handbook is `robot/README.md` in `GitMISMO/scheduler-data`.
