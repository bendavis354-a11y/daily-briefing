---
name: send-to-everyone
description: Send a new version of the daily briefing to its owner to try, then to the people who have it, or take one back. Use when the owner of this kit asks to try a change on their own briefing, to push an update, fix or improvement out to everyone, to undo an update, or asks which version people have.
---

# Send a new version to everyone

Each person has their own copy of the briefing, made with `setup/new-person.mjs` from
`template/`. Before each run their copy looks at `setup/release.json` on `main` here and
takes the commit it names. Merging a change to that file is what sends it. Nothing else
reaches them.

The owner may not be technical. Speak plainly, do the steps yourself, and leave them only the
merge.

## Send

Suggest trying it first: the owner's own briefing takes it at its next run, and everyone else
a day later if it was good. Skip that only if they want to, or for a small urgent fix.

1. See what would go out: `git diff --stat <commit in setup/release.json> HEAD -- template setup`.
   Say in two or three plain sentences what will change for people.
2. `npm install`, then fix what `npm test` and `npm run scan` find. If `setup/HANDOVER.md`, `setup/page.html` or
   `setup/project.json` changed, run `npm run page`. Commit everything and push your branch.
3. `node setup/release.mjs --first "…"`, with one or two sentences for the people who get it:
   what is better, no technical words. It runs every test and raises the version number.
   To send it to everybody at once, leave out `--first`.
4. Commit `setup/release.json`, push, and open a pull request called "Try version N on my own
   briefing" or "Send version N to everyone", with those sentences in it. Keep the commit that
   `release.json` names: the owner merges with **Merge pull request**, not with a squash.
5. Give the owner the link: pressing the green button sends it, and it arrives with the next
   briefing. Never merge it yourself. Do not send a version the owner did not ask to send.
6. If the page changed, publish `dist/setup-page.html` as a new version of the setup page (its
   slug is `page` in `setup/project.json`). Do this after the merge.

**After a trial:** ask how their briefing was. If it was good, `node setup/release.mjs
--everyone`, then steps 4 and 5. It sends exactly what was tried, not what was changed since.

## Take back

`node setup/release.mjs --undo "…"`, then steps 4 and 5. While something is being tried, that
takes back the trial. Otherwise everybody returns to the version before at their next
briefing. Both happen under a new number.

## Who has what

The version number is at the bottom of each person's page. It cannot be seen from here: their
copies are private and report nothing. If someone is behind, they open
claude.ai/code, choose `daily-briefing` and ask "why is my briefing behind?".
