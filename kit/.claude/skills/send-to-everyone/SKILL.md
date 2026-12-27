---
name: send-to-everyone
description: Send a new version of the daily briefing to the people who have it, or take one back. Use when the owner of this kit asks to push an update, fix or improvement out to everyone, to undo an update, or asks which version people have.
---

# Send a new version to everyone

Each person has their own copy of the briefing, made with `setup/new-person.mjs` from
`template/`. Before each run their copy looks at `setup/release.json` on `main` here and
takes the commit it names. Merging a change to that file is what sends it. Nothing else
reaches them.

The owner may not be technical. Speak plainly, do the steps yourself, and leave them only the
merge.

## Send

1. See what would go out: `git diff --stat <commit in setup/release.json> HEAD -- template setup`.
   Say in two or three plain sentences what will change for people.
2. `npm install`, then fix what `npm test` finds. Commit everything and push your branch.
3. `node setup/release.mjs "…"`, with one or two sentences for the people who get it: what is
   better, no technical words. It runs every test and raises the version number.
4. Commit `setup/release.json`, push, and open a pull request called
   "Send version N to everyone", with those sentences in it.
5. Give the owner the link: pressing the green "Merge pull request" button sends it, and each
   person gets it at their next briefing. Never merge it yourself. Do not send a version the
   owner did not ask to send.
6. If `setup/HANDOVER.md` or `setup/page.html` changed, run `npm run page` and publish
   `dist/setup-page.html` as a new version of the setup page (its slug is in
   `setup/project.json`). Do this after the merge.

## Take back

`node setup/release.mjs --undo "…"`, then steps 4 and 5. Everybody returns to the version
before at their next briefing, under a new number.

## Who has what

The version number is at the bottom of each person's page. It cannot be seen from here: their
copies are private and report nothing. If someone is behind, their Claude can run
`node update.mjs` in their repository and read the reason it gives.
