# Daily briefing kit

Sets up a private daily briefing for someone, in their own Claude account: one page, written
each morning from their Gmail and Google Calendar. This repository holds the kit only. No
person's mail, name or key belongs here, and it must be public, because every copy fetches
its updates from here without signing in.

## Giving it to someone

Send them the setup page. They connect Gmail, Google Calendar and GitHub and press a button
that opens Claude with the whole task written out. Claude does the rest, and tests it. The
task is `setup/HANDOVER.md`. `npm run page` builds `setup/START.md`, which the button opens,
and the page as `dist/setup-page.html`; that one is published as a Claude artifact.

## Changing it

- `template/`: the scripts, prompts and page every copy gets. `{{NAME}}`, `{{EMAIL}}` and the
  other blanks are filled in by `setup/new-person.mjs`.
- `setup/files/`: what a copy gets once, when it is set up, and no update replaces: the
  updater, the lock (`guard.mjs`, `settings.json`) that stops Claude from sending mail or
  changing the calendar, a `CLAUDE.md` and a README.
- `template/prompts/help.md`: what a person's Claude does when they say the briefing did not
  come, or want something changed. `template/src/check.mjs` tells it what is not in order.
- `setup/project.json`: where this kit lives. Copies look for updates there.
- `setup/practice.mjs`: a whole briefing from invented mail. The tests use it, and every copy
  does before it accepts an update.

```bash
npm install
npm test
```

## Sending an improvement out

Every copy runs its `update.mjs` before each briefing and takes the commit named in
`setup/release.json` on `main`. A change reaches nobody until that file changes. Ask Claude to
"send it to me first" and, a day later, to "send it to everyone": the steps are in
`.claude/skills/send-to-everyone/SKILL.md`.

```bash
node setup/release.mjs --first "What changed, in plain words."
node setup/release.mjs --everyone
node setup/release.mjs --undo "Why. The version before comes back."
```

If an update fails its practice run or this repository cannot be reached, a copy keeps the
version it has. If one fails in a real run, that copy goes back by itself.

Copies in use depend on `setup/release.json` (`version`, `commit`, `changes`, `files`, `trial`),
on `node setup/new-person.mjs` with `--for` and `--change`, on `src/run-kind.mjs` with the two
prompts it leads to, on `prompts/help.md`, `src/check.mjs` and `src/save-memory.mjs`, and on
the result line of `update.mjs`. Keep those working, and keep this repository's name and address.

Whoever can merge here decides what runs in everyone's briefing. Protect the account.
