# Daily briefing

A private daily briefing for NAME: what happened in the mail, what needs an answer,
and what the week holds. A scheduled Claude task writes it and publishes it as a
private page in NAME's own Claude account.

**Keep this repository private.** It holds the briefing's memory, which is a summary of
NAME's mail, together with the key that opens it.

- `person.json`: whose briefing this is, the time zone and the address of the page.
- `prompts/`: what each run does. `src/`: the scripts it uses.
- The `claude/briefing` branch: the memory, saved after every run, and the newest version
  of the briefing once an update has arrived.
- `update.mjs`: fetches improvements before each run, from the public repository named in
  `person.json`. It replaces the prompts and scripts, and never `person.json`, itself or the
  blocks in `.claude/settings.json`. To stop updates, change `node update.mjs` to
  `node update.mjs --stay` in the scheduled task.

To change the time, pause it or stop it: https://claude.ai/code/routines

It only reads. It never sends mail, writes drafts or changes the calendar.
