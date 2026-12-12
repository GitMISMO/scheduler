# Scheduler data inventory (sched-inventory, CN-481, Dec 12, 2026)

One page, following `DATA-RETENTION.md` in GitMISMO/mismo-connections (5 years without activity; 2 years for
email-only contacts). Writing this changed no data and cleared nothing. Counts are as of Dec 12, 2026; no names.
The data lives in GitMISMO/scheduler-data (`data/`); this repository holds only code.

## Who the personal data is about
Outside guests and requesters (name, email, organization), MISMO staff (names, @mismo.org addresses), and anyone who emails scheduling@mismo.org.

## Files and what they hold
| File (scheduler-data/data/) | Personal data | Kept today |
|---|---|---|
| `requests.json` | Open and recent requests: guests' name, email, organization, poll answers and notes; requester name and email; the original email snippet and reply details; log lines | Until the request finishes, then moved to the month archive |
| `archive-YYYY-MM.json` (now `archive-2026-11.json`) and `archive-index.json` | Finished requests, same fields as above | Two years after the month it finished, then anonymized (`anonymize()` in robot/archive.mjs: guest names, emails, notes, original email removed; dates, organization, MISMO staff and outcome kept) |
| `inbox.json` | Every email to scheduling@: sender name and address, to, cc, subject, body, times | Body cut to the newest message after 14 days; entry dropped after 120 days |
| `outbox-sent.json` | Record of each email sent: recipients (to, cc), subject, kind, request id | 120 days |
| `outbox.json` (when present) | Emails the page has queued: recipients and text | Until sent |
| `availability.json` | Staff ids and free/busy slot strings only (no meeting details) | Replaced every 30 minutes |
| `health.json`, `health-report.json` | None (system status only) | 120 days of history |

Also, GitHub keeps earlier versions of every file (see DATA-RETENTION.md, "Two Things to Know").

## What counts as activity here
For a guest or requester: any request they appear on (created, updated, booked, answered a poll, replied to an email). Any new activity starts the 5 years over. Contacts known only from an email to scheduling@ with no request, poll answer or booking count as email-only (2 years from their last email).

## How many people the rule would clear now
- Guests and requesters on requests and the archive: about 60 distinct outside email addresses; **0** would be cleared (the oldest activity is Nov 2026).
- Email-only senders in `inbox.json`: 29 distinct addresses; **0** would be cleared (the oldest email is Nov 2026, and the inbox drops emails after 120 days anyway).
- Total the rule would clear now: **0**. The first people could be cleared in Nov 2028 (email-only) and Nov 2031 (others), though the Scheduler's own shorter limits above already remove most details sooner.
