# Changelog

One line per change people would notice. Newest first.

- Dec 6, 2026: A page safety list (Content-Security-Policy) on the Scheduler and the guest answer page, so only MISMO's own code can run and data can only go to MISMO's save relay (CN-234, sched-csp). Changes now go live only after the page checks pass (Checks and Publish, sched-gate).
- Dec 5, 2026: Health alerts now go to the Failure Watcher, which emails Jonna only when she needs to approve something (CN-180). The robot writes `data/health-report.json` in scheduler-data each run; Vanessa still gets the Scheduler Health emails, now without Jonna copied. System Health is unchanged.
- Nov 30, 2026: Background problems now show on System Health instead of pop-ups (CN-120): the "GitHub is busy" wording, the "Self-serve links aren't switched on" banner, the flow names on an empty Team Availability page and raw flow errors on invitations are gone from the working pages; the guest-link routes, Team HQ's staff list and reminders, GitHub's hourly limit and a full requests file are System Health lines instead, and the System Health dot in the menu shows only for Jonna. Messages about your own save stay, worded calmly.
- Nov 29, 2026: Saves wait out GitHub's hourly limit instead of failing (CN-117): a change made while GitHub is busy is kept on the page and saves by itself a few minutes later, and the page looks for other people's changes less often (every 2 minutes, 3 when left alone, nothing while its tab is hidden).
- Nov 26, 2026: Masthead matches the other MISMO tools (CN-053): the MISMO logo sits in exactly the same spot as in Certification Management; the old December hat is gone (the shared one now appears by itself).
- Nov 25, 2026: The browser’s Back button now works (CN-033): Back goes to the last page you were on and closes an open panel or dialog first; it never undoes a change.
- Nov 25, 2026: Browser tab icon now matches mismo.org (CN-030), on the staff tool and the guest page.
