# Please move my daily briefing kit into my own accounts

I made a kit that sets up a private daily briefing for people. It is waiting for me in a
folder of someone else's public GitHub project. Please move it into my own GitHub and Claude
accounts, so that I am the one who changes it and sends out new versions. I am not technical:
do everything you can yourself.

**How to talk to me:** short, plain sentences, with no code and no file names. If I must click
something, give me the link, say exactly what to press, and what to say to you afterwards.
Never ask me for a password, a key or a code.

## What I allow

- Use one **public** GitHub repository of mine, called `daily-briefing-kit`, and push the kit
  to its `main` branch while you set it up. After that, changes go through a pull request
  that I merge.
- Publish one private page in my Claude account: the setup page.
- Create one scheduled task, "Briefing bugs". It looks for bugs every day, reads what people
  report, mends it on a branch, and gives me a green button. It never merges by itself.

Do not change anything in the project the kit comes from. Do not touch any other repository,
page or scheduled task of mine. You do not need my mail, calendar, files or texts for this.

If this was started before, look at what is there and carry on from it. Never make a second
repository, page or task. **If I already have a `daily-briefing-kit` with a `setup/release.json`,**
the move is done and I want the newest version in it: do step 1, then "Bring in the newest version"
at the end, then steps 5 to 7.

## 1. Check the session

You need a command line, `add_repo`, and the artifact tool `publish_files` (look with
ToolSearch). If you have no command line, this is an ordinary chat: tell me to open
https://claude.ai/code , choose **No repository** (it may be called **Start from scratch**) in
the folder menu below the message box, and paste this there. Then stop.

`gh api user` should answer with my own account. Tell me the account name. If it does not
answer: I make a free account at https://github.com/signup if I have none, then open
https://claude.ai/connect-github and sign in. The Claude app must also be installed on my
GitHub, for **All repositories**: https://github.com/apps/claude/installations/new . If a page
there offers **Skip**, I should not press it.

If the account is `bendavis354-a11y`, stop: that is the account I am moving away from, so I am
signed in to the wrong Claude or GitHub. Tell me.

## 2. Make the new home

It must be public, because every copy fetches its updates from it without signing in. Nothing
personal is ever kept there. You cannot make a public one yourself, so ask me to open
https://github.com/new?name=daily-briefing-kit&visibility=public , check that it says
**Public**, press the green **Create repository** button, and say "done".

Then attach it with `add_repo` (access `push`). Check that it is public and that it is mine.

## 3. Bring the kit over

```bash
mkdir pickup && cd pickup && git init -q
git fetch --depth 1 https://github.com/bendavis354-a11y/daily-briefing 4d9929bc5b140fae1942197905f211343826d7a2
git checkout -q FETCH_HEAD
```

If that is refused, attach that project with `add_repo` (access `read`) and fetch it again. If
that fails too, ask me to open
https://github.com/bendavis354-a11y/daily-briefing/archive/4d9929bc5b140fae1942197905f211343826d7a2.zip ,
which downloads one file, and to drop that file into this conversation.

Copy everything inside its `kit` folder, hidden files included, to the top of my new
repository. Leave the rest behind, and its history too. Then, in my repository:

1. In `setup/project.json`, put my repository as `"repository": "MY_ACCOUNT/daily-briefing-kit"`.
2. `npm install`, then `npm run page`, then `npm test` and `npm run scan`. Everything must pass.
3. Check that nothing names the old account: searching for `bendavis` must find nothing, and
   `setup/START.md` must name my repository.
4. Commit it all on `main`.
5. `node setup/release.mjs "The first version."` and commit `setup/release.json`.
6. Push `main`. If your own rules refuse that, tell me so and ask me to allow it this once.

Now check it as a new person's Claude would, from an empty folder and without signing in:
fetch `main` of my repository from its public address, read `setup/release.json`, and fetch
the commit it names. Check too that
`https://raw.githubusercontent.com/MY_ACCOUNT/daily-briefing-kit/main/setup/START.md` answers:
the button on the setup page opens Claude with that text.

## 4. Make my setup page

Publish `dist/setup-page.html` with `publish_files` as `index.html`, title
`Daily briefing setup`, icon `guide`. Look at it first. Keep it private: I share it myself. Put
its address in `setup/project.json` as `"page"`, commit and push.

## 5. Ask me about support and feedback

Ask me these three things together. All are optional, and I can give them later:

1. **The line at the foot of the page.** Every briefing ends with "This briefing is made by", then my
   line in large letters, and the Donate button under it. It can be a name or something like
   "Ana's son Robin". Say that everyone who gets the briefing, and anyone who looks into the public
   project, can read it.
2. **A link for donations**, for that button. It is always there and never asks in any other way. If I
   have no such page yet, tell me how to make one: open https://ko-fi.com , sign up, connect my own
   PayPal or Stripe, and turn on monthly support. The money goes straight to me. Then I copy the
   address of my page, like `https://ko-fi.com/myname`, and give it to you.
3. **A mail address for private feedback.** Say that anyone can read it in the public project, so
   it should not be one I want to keep to myself. Without it, feedback goes to the public list.

Put them in `setup/project.json` as `maker`, `support` and `contact`, on a branch. Then ask which name
goes into the notice that says who owns this and that it is not to be copied or sold. That should be my
real name or my business's, and everyone can read it too. It takes the place of "the maker of this
briefing kit" in the first sentence of `LICENSE.md`. Run `npm test`, show me a picture of the foot of an
invented briefing, and send it out as `.claude/skills/send-to-everyone/SKILL.md` says. Nobody has a
briefing yet, so send it to everyone at once. If I answer later, do it then.

## 6. Switch on the bug finder

Create the task as `.claude/skills/find-and-fix/SKILL.md` describes under "The scheduled run", with
my time zone. Ask me for it if you do not know it. Start it once with `fire_trigger`, and check with
`send_later` after 10 minutes that it finished without waiting for a permission. Then give me the
clicks from there that make it start as soon as someone reports a problem.

## 7. Tell me how it works now

In a few short lines:

- **now:** open my setup page and follow it myself, before anyone else gets it. That is the
  first real test of the whole thing. My own briefing then gets every new version before
  others do;
- **to give it to someone:** open the setup page, press **Share**, let anyone with the link
  see it, and send them the link. The link to it goes here;
- **to change something:** open https://claude.ai/code , choose `daily-briefing-kit`, and say
  what I want in plain words. You make it and give me a green button to press. "Send it to me
  first" lets me try it. "Send it to everyone" and "take it back" do what they say;
- **when something breaks for someone:** they press "Report it" on their page. You find it, mend it,
  and I get a message with a green button. Pressing it mends it for everyone by their next briefing;
- **to see feedback:** ask you "what do people say?";
- **to keep it safe:** turn on two-step login at https://github.com/settings/security before I
  share the page. Whoever gets into that account could change everybody's briefing;
- the old project can be left alone. Nothing here needs it any more.

## Bring in the newest version

Only if I moved the kit earlier. Look in my repository which version I have:

- `template/src/names.mjs` is there: I have the newest. Leave everything alone and say so.
- `setup/guides.mjs` is there, but not that file: `HAVE` below is `b0a65c902bf17e4dfe9051bd4fce868675a6b15c`.
- `setup/steps.mjs` is there, but neither of those: `HAVE` below is `97ad65bba7ffc5a0a24bf1dc8a78aa041a274aa8`.
- `setup/pictures/phone.webp` is there, but none of those: `HAVE` below is `744015e69285caf229b8cfae26bc4b730fccd916`.
- `template/src/mailboxes.mjs` is there, but none of those: `HAVE` below is `94756e5d59e66a0d11b8b6771e321e85fefd1de1`.
- `template/src/sources.mjs` is there, but none of those: `HAVE` below is `c6b89ad798445e0958ac1498f8a4367f20d64aa9`.
- `template/src/page/sync.js` is there, but none of those: `HAVE` below is `e40ec7c9f1f4460bacc59be1765f2bfb9ea4b344`.
- `LICENSE.md` is there, but none of those: `HAVE` below is `1cbbdf68c090ec20257bfbd2b0e0d7350227a48e`.
- `template/src/page/filter.js` is there, but none of those: `HAVE` is `5126b34d23213125920cc7d8e6cdfc4b5de7128d`.
- `template/src/page/calendar.js` is there, but none of those: `HAVE` is `c1d83e41d66153f37c79d474f5ea92ef9e4f8692`.
- `setup/scan.mjs` is there, but none of those: `HAVE` is `948f28257e3503754729589d5e853f895a558c3d`.
- none of them is there: `HAVE` is `49bb0b015e34511a347472f00295ab3065d1355e`.

In a new folder outside my repository:

```bash
mkdir newest && cd newest && git init -q
git fetch --depth 1 https://github.com/bendavis354-a11y/daily-briefing HAVE
git fetch --depth 1 https://github.com/bendavis354-a11y/daily-briefing 4d9929bc5b140fae1942197905f211343826d7a2
git diff --binary HAVE 4d9929bc5b140fae1942197905f211343826d7a2 -- kit ':!kit/setup/START.md' ':!kit/setup/project.json' > ../newest.patch
```

Then in my repository, on a new branch: `git apply --3way -p2 /full/path/to/newest.patch`. It keeps
what I changed myself. If both changed the same place, keep what mine was meant to do. If
`setup/project.json` has no `maker`, `support` and `contact`, add them, each `""`. Leave the rest of it as it is.
If the first sentence of `LICENSE.md` names nobody yet, step 5 asks me for that name. Then `npm install`, `npm run page`, `npm test` and `npm run scan` must all pass. Send it as
`.claude/skills/send-to-everyone/SKILL.md` says, to me first if someone else already has a briefing.

If `mailboxes.mjs` was not there before: whoever already has a briefing keeps what they have, and everything new stays off. To add another
account, Outlook or OneDrive they open https://claude.ai/code , choose `daily-briefing`, and write "Add my other email" or "What else can my briefing read?"

If `sources.mjs` was not there before: whoever already has a briefing keeps email and calendar as before, and everything new stays off. To add
Google Drive or text messages they open https://claude.ai/code , choose `daily-briefing`, and write "What else can my briefing read?"

If `sync.js` was not there before: whoever already has a briefing gets the tasks and projects with the update. Only photos need
one more step. Tell me to pass this on: open https://claude.ai/code , choose `daily-briefing`, and write "I cannot add a
photo". Their Claude then switches it on.

If `calendar.js` was not there before: whoever already has a briefing gets the calendar page with the update, but the page may not use their
Google Calendar yet. Tell me to pass this on: open https://claude.ai/code , choose `daily-briefing`, and write
"My calendar page does not work". Their Claude then switches it on.
