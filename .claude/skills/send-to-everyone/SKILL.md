---
name: send-to-everyone
description: Send a new version of the daily briefing to the other people who have it, or take one back. Use when Ben asks to push an update, fix or improvement out to everyone, to undo an update he sent, or asks which version people have.
---

# Send a new version to everyone

Other people have their own copy of this briefing, made with `setup/new-person.mjs`. Before
each run their copy looks at `setup/release.json` on `main` here and takes the commit it
names. Merging a change to that file is what sends it. Nothing else reaches them.

Ben is not technical. Speak plainly, do the steps yourself, and leave him only the merge.

## Send

1. See what would go out: `git diff --stat <commit in setup/release.json> HEAD -- src prompts schemas assets setup package.json`.
   Tell Ben in two or three plain sentences what will change for other people. Changes that
   only concern him (texts, his work accounts, the Mac, `deploy/`) are not in their copies.
2. Fix what `npm test` finds, above all in `setup/`. Commit everything and push the branch.
3. `node setup/release.mjs "…"`, with one or two sentences for the people who get it: what is
   better, no technical words. It runs every test and raises the version number.
4. Commit `setup/release.json`, push, and open a pull request called
   "Send version N to everyone", with those sentences in it.
5. Give Ben the link: pressing the green "Merge pull request" button sends it, and each
   person gets it at their next briefing. Never merge it yourself. Do not send a version he
   did not ask to send.

## Take back

`node setup/release.mjs --undo "…"`, then steps 4 and 5. Everybody returns to the version
before at their next briefing, under a new number.

## Who has what

The version number is at the bottom of each person's page. It cannot be seen from here: their
copies are private and report nothing. If someone is behind, their Claude can run
`node update.mjs` in their repository and read the reason it gives.
