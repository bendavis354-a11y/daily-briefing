# Daily briefing

A private daily briefing for NAME: what happened, what needs an answer, and what the week holds.
A scheduled Claude task writes it and publishes it as a private page in NAME's own Claude account.

**What it reads,** because NAME chose it: READS. Nothing else.

**Keep this repository private.** It holds the briefing's memory, which is a summary of
what was read for NAME, together with the key that opens it.

- `person.json`: whose briefing this is, what it may read, the time zone and the address of the page.
- `prompts/`: what each run does. `src/`: the scripts it uses.
- The `claude/briefing` branch: the memory, saved after every run, and the newest version
  of the briefing once an update has arrived.
- The `texts` branch, if text messages were chosen: those of the last two days, scrambled. NAME's Mac
  replaces them every hour.
- The `account-…` branches, if further Google accounts send their mail themselves: that of the last two weeks, scrambled. A small
  script in each account replaces it every hour.
- `update.mjs`: fetches improvements before each run, from the public repository named in
  `person.json`. It replaces the prompts and scripts and nothing else.
- `.claude/`: the lock. In this repository it stops Claude from reading what was not chosen, and from
  sending, changing or deleting anything.

The briefing is free for NAME's own use, and not to copy or sell. `LICENSE.md` in that public
repository says who owns it.

**If something is wrong or should change:** open https://claude.ai/code , choose this
repository, and say it in your own words. "My briefing didn't come." "Send it at 7."
"Stop reading my Google Drive." "Add my other email." "Stop the updates."

The scheduled task itself is at https://claude.ai/code/routines

By itself it only reads. It never sends mail or texts, writes drafts, or changes the calendar or a file. NAME can
change the calendar on the page, and only by pressing Save, Delete or an answer there.
