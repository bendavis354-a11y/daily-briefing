# daily-briefing

A private daily briefing for Ben, assembled from three mailboxes, a calendar and
his iMessages, and published as a password-protected page on GitHub Pages.

## How it fits together

Three moving parts, each with a different job and a different clock.

**The daily run**, at the hours set in the scheduled task, America/New_York. An agent session reads the personal
mailbox through the Gmail connector, runs `src/run-full-briefing.mjs` to scan the
Workspace mailboxes and assemble the facts, writes the analysis, renders the
page, encrypts it, and pushes `index.html` and `state.enc` to the
`claude/briefing` branch. The scheduled task only tells it to read
`prompts/routine-prompt.md` or `prompts/update-prompt.md`, so a change to those counts
from the first run after it is merged into `main`.

**The fact refresh**, about once an hour, in `.github/workflows/refresh-facts.yml`.
Each upload of texts from the Mac starts it, through a small workflow that
`src/install-refresh-trigger.mjs` keeps on `claude/briefing`. A schedule is the
backstop while the Mac is off; GitHub honours it only every few hours.
Plain deterministic code, no model. It re-scans the Workspace mailboxes and
publishes `status.enc`, a small encrypted snapshot of which threads now await a
reply. The page's "Check for updates" button pulls it, so a briefing opened at
9pm can be told which of its asks he has already dealt with. It commits only
when the facts actually changed.

**The iMessage exporter**, hourly and on every wake, on Ben's Mac. See `mac/README.md`.
It publishes `imessages.enc` to the same branch.

The analysis is written once and must hold all evening. The facts underneath it
move on their own.

## Setup the workflow needs

The refresh workflow reads six repository secrets, under Settings → Secrets and
variables → Actions. They are the same values the daily run already uses:

| Secret | What it is |
|---|---|
| `GOOGLE_OAUTH_CLIENT_ID` | the Google OAuth app |
| `GOOGLE_OAUTH_CLIENT_SECRET` | the same app's secret |
| `GMAIL_ACCOUNTS_JSON` | the account list, as raw JSON with no surrounding quotes |
| `GMAIL_REFRESH_TOKEN_HEARTSPRING` | durable Workspace token |
| `GMAIL_REFRESH_TOKEN_BIODYNAMICS` | durable Workspace token |
| `BRIEFING_PASSWORD` | the page password, which is also the encryption key |

The personal account is deliberately absent. Its consumer OAuth token expires
weekly, which is why that mailbox is read through the connector in an agent
session rather than by a scheduled script. Its threads still settle: a reply
sent from a Workspace address joins the thread it answers, whichever inbox the
question arrived in.

## Answering from a different account

Ben reads most mail in the personal inbox and answers from whichever account
fits. `src/continuity.mjs` treats that as one thread:

- every thread his scan touches is read whole, so his answer arrives together
  with the message it answers;
- messages join on any shared identity (Message-ID, References, or either
  mailbox's Gmail thread id), and failing that on subject plus a correspondent
  in common, unless two threads could match;
- only an answer sent after the question settles it, and a forward or a note to
  himself is not an answer.
- reactions, out-of-office notices and RSVPs do not reopen a thread, but a direct
  question to him in a group thread does;
- his answers to invitations are read from the calendar, since no email shows
  them;
- unanswered work mail stays listed for 14 days rather than two.

What it cannot see: an answer given by phone, by text or in person, or by someone
else on his behalf. A new email on a different subject is shown as a possible
answer only. Answers sent from the personal account appear at the daily run, not
in the hourly refresh.

`/tmp/threads.md` then gives the analysis step each thread's full timeline with
his own words in it, and `merge-narrative.mjs` refuses a brief that says he has
not answered a thread on which he spoke last.

## Opening things in the right account

`src/home-account.mjs` gives each thread a home: the account it was sent to. The
page's main link opens it there, with the personal copy as a second link when
one is known. Files linked in a thread open under the same account.

Work links go through Google's account chooser. A plain `authuser` link drops
Ben on the default account's home page when the browser is not signed in to the
work account; the chooser asks him to sign in and then continues.

## The two layouts

The main page shows one story per matter, whether it came by email, text or
calendar. It has four places under one row of names at the top, each with an address:

- **Briefing** (`#briefing`): the bottom line, the week and any possible plans, then every
  story as one closed row with its name, the next thing to do and by when. A tap opens
  it. First his turn, then what waits on others, then what is good to know.
- **Tasks** (`#tasks`): everything still open. The Briefing only says how many tasks
  belong to no story, and which comes first.
- **Projects** (`#projects`, and `#project-<id>` for each): there only if he uses them.
- **Search** (`#search`): one box for everything on the page, open or finished, and for the
  notes on earlier stories the memory still holds. A result opens the place it was found in.

Everything runs at full width; there is no side column. `npm run build` makes the page as
`dist/new.html`, and `src/deploy-briefing.mjs` publishes it as `index.html` (and as
`new.html`, for older links). The earlier layout, built as `dist/index.html`, is
published as `classic.html`. All use the same password.

- `src/refs.mjs` gives each message, text, event and open item a short name. The
  brief cites those names; `src/stories.mjs` turns them into labels and links and
  rejects a name that does not exist, a quote nobody wrote, a view pinned on the
  wrong person, or a question he has already answered.
- `src/page-facts.mjs` works out the week, the clashes and the full list. An item
  no story covers still gets its own row, so nothing can be dropped.
- `src/asks.mjs` decides which of those rows are tasks. A message stays on the list only
  if it asks Ben something; the rest go to "Set aside" with the reason.
- Tasks has search, sort by due date, age, person or type, filter by type and account,
  and the tabs To do, Put off, Done and Set aside. He can move a task between them. That is kept with the ticks.
- The box ticks a task, the rest of its line opens it, on every page. It shows the words of the
  message that asks (`src/words.mjs`), the event, how the story stands, and by when. The words
  are an excerpt, kept with the task in the encrypted memory, so they outlast the scan.
- `src/render-stories.mjs` and `src/page/` draw the page. If it fails to build,
  the classic page is published at `index.html` instead.

### Opening an old copy

A page left open can be a day old. `status.enc` names the newest briefing, so "Check for
updates" loads it, and the page offers it by itself. Loading is a reload in the same tab.
The password screen keeps the password for that tab in `sessionStorage` until the tab is
closed, so nothing has to be typed again. A new tab always asks. The button brings the
newest briefing that has been published. It cannot start a run.

### Several runs a day

`src/run-kind.mjs` decides what a run does, whatever the schedule. The first run of the
day writes a full briefing about today, and the first one from 3:30 PM writes one about
tomorrow. Any other run is an update (`prompts/update-prompt.md`): `run-full-briefing.mjs
--update` lists only what is new, the brief names only what is different, and
`src/keep.mjs` carries the rest over with its sources. With nothing new it stops and
publishes nothing. Memory keeps one note per story per day, however many runs there are.

### Ticking actions for him

When the brief is written, each action can say what would show it is done: he writes to
someone, a confirmation arrives, the calendar changes. `src/proof.mjs` checks that
request, and the memory keeps the list until the next brief.

- `src/refresh-status.mjs` looks for those signs in the work mailboxes, their
  calendars and the latest texts, each time the Mac uploads. The page looks for new
  facts when it opens and every ten minutes while it is in view.
- The same facts carry the last messages of each work thread. What was said after the
  brief was written appears in the story or note it belongs to, as it was sent.
- The daily run looks again, and only it can read his personal mail and calendar.
- A clear sign ticks the box and says why, with Undo. A weaker one asks "Looks done?".
  Nothing seen means nothing: a phone call leaves no trace here.
- Ticks and undos are kept in the browser, so each device has its own, unless he shares
  them as described next.

### The same ticks everywhere

Optional. Under Tasks, "Make my ticks count everywhere" walks him through making one
GitHub key and pasting it, once, on one device. From then on:

- `src/page/sync.js` keeps his ticks, undos, moves and checklists in the text of one
  locked GitHub issue of this repository, encrypted with the briefing's password. The
  key is in the same encrypted text, so his other devices need only the password.
- The key can write issues of this repository and nothing else. The form it opens on GitHub
  is filled in with "No expiration", so it is made once. If GitHub or he ends it, the page
  says so. Deleting it on GitHub (Settings, Developer settings) stops the sharing at once.
- `src/ticks.mjs` reads the issue at the start of every run, before anything is written.
  An "Undo" keeps open what was ticked for him by mistake. If the issue cannot
  be read, the run uses the ticks it read last and prints a `WARN` line.
- The later change wins, entry by entry, so two devices without a connection do not
  overwrite each other. Entries are kept for 45 days.
- With a new password, he sets it up once more. The old password still opens the old issue
  and its earlier versions, and the key is in there. So first delete the old key on GitHub
  (Settings, Developer settings, Fine-grained tokens, "Briefing ticks"), then delete the
  old issue. Closing it is not enough.

### Links and suggested replies

`src/links.mjs` finds the links in every email, text and event, drops what nobody opens for
the work (unsubscribe, social media, logos), and names the file or software behind the rest:
Google files, Dropbox, SharePoint, DocuSign, Zoom, and building software such as Procore,
Buildertrend or JobTread. A new one is a line in its list.

- **Beside each step, story and project** stands the email, text or event it came from, and
  the file or software page to work on, if there is one. Claude can choose a better link or
  none (`links` in the brief), but only one that was in the mail: no address can be made up.
- **Other software needs no connection for this.** Its notification emails carry the link to
  the exact task or file, and that is what the page opens.
- **Suggest a reply**, folded under a step, holds a few sentences to change and copy. What is
  his to decide stands in [brackets]. Nothing is sent, and no draft is saved in Gmail. The
  merge step refuses one for a message he has answered since. To turn it off, tell the
  scheduled task to write no draft replies.

### What happens to finished things

`src/done.mjs` keeps a record of everything finished, whether he ticked it or the mail,
texts or calendar showed it. It lives in the encrypted memory for 90 days (at most 300
entries). The "Done" tab shows the last 30 days, by day, and can be searched.

- **It goes away** from the to-do list, with the to-do and the email behind it, and the
  merge step refuses to ask again. That holds for every later briefing, not only the next.
- **It is still heard of** when his part is done but the matter is not: someone owes him an
  answer, or a date is ahead. The analysis step decides that and says who has the next move.
- **It comes back** when someone writes again and asks for something, or says they have not
  had it. The row says what he ticked and when. A thank-you goes to "Set aside".
- **A tick covers what that briefing had read.** A question that came in after the page was
  written, but before he ticked, stays open.
- **One of two things done** on a thread leaves the thread open for the other.
- **Unticking** a row under "Done", even weeks later, puts it back on the list in its own
  words, where it lives as long as any other to-do.
- **Undo** is offered for a few seconds after every tick, move or change.

### His own tasks, and later

`src/own.mjs` brings what he writes on the page into the next briefing. Both travel with the
ticks, so they need "Make my ticks count everywhere". Without it they stay on that device.

- **Add a task** puts his own words on the list, with a day if he wants one. It is never
  merged with another, never ages out, and stays until he ticks or removes it. Claude reads
  it and does not list it twice. If an email, a text or an event is about it, the task links
  to that (`related` in the brief).
- **More for a task:** a time, coming back (daily, weekly, every two weeks, monthly, yearly),
  notes in which a pasted address becomes a button, and up to six files. "Also put it in my
  calendar" opens Google Calendar's form, filled in; he presses Save there. Ticking a task
  that comes back makes the next one.
- **Files** (`src/page/files.js`) stay in the browser. If ticks count everywhere, they also
  go, encrypted with the briefing's password, in pieces under the locked GitHub issue, so his
  other devices can open them. Photos are made smaller first; anything over 1.5 MB is refused
  and belongs in Google Drive, with its link in the notes. The pieces of a file are deleted
  a few days after its task is removed, or a month after it is done. Anyone with the page's
  password could read them, so papers with bank or health details are better off in Drive.
- **Remind me later** takes a task off the list until a day he picks. It waits under "Put
  off", no briefing brings it up before then, and on its day it is back. If someone writes
  about it sooner, it comes back sooner. He can put it back himself at any time.

### Projects

Optional. Until there is one, a line under Tasks is the only sign of it. When several
emails, texts and dates are one piece of work, the full briefing may suggest it as a
project, at most one a day. Ben presses Keep, Rename or No thanks. He can also start one
himself. `src/projects.mjs` does the rest:

- **Started by him.** He gives a name and, if he likes, a line on what it is about. The next
  run must look for the emails, texts and dates that belong to it, and may find none.
- **Filled by him.** On a project's page he can add a task or choose from his list. A task
  he puts in brings its email thread along. His choice outranks Claude's.
- **Finished.** "This project is finished" moves it to the foot of Projects, where it can be
  read or opened again for a year. It is no longer kept up to date or suggested again.

- **What it holds.** Threads, single texts, events, stories and tasks. New mail on its
  threads joins by itself, and the analysis step adds other threads about the same job.
- **On the page.** Projects is a place of its own, next to Tasks. Each project opens an overview: where it
  stands, what waits on him, what waits on others, key dates, the emails and texts behind
  it, and what is finished. Tasks can be sorted and filtered by project.
- **Kept true.** Every line cites a message. The merge step refuses a brief that skips a
  project with new mail, waits on someone who has written since, or says "tomorrow" in
  a text that stays up for days. A date taken from his calendar moves with the event.
- **His choices** travel with the ticks, so projects need "Make my ticks count everywhere".
  Without it, a choice counts on that device only and the project goes away after 14 days.
- **No is final**, also under another name. "Stop suggesting projects" ends the suggestions;
  a line at the foot of the page turns them on again. "Put it away" removes only
  the grouping. The tasks stay.
- An unanswered suggestion goes away after 14 days and can come again after 90.

To see what a refresh would find, without publishing it:
`node src/refresh-status.mjs --dry-run /tmp/facts.json`

To see it on an invented day, without any mail, password or network:

```bash
npm run rehearse
```

It writes `dist/rehearsal.html`, where Ben has since dealt with some of the actions.
It runs copies of the real scripts in a temporary
folder that has no connection to the live briefing.

## Running it by hand

```bash
npm install
CONNECTOR_MESSAGES_FILE=/tmp/connector-personal-messages.json \
CONNECTOR_EVENTS_FILE=/tmp/connector-calendar node src/run-full-briefing.mjs
node src/merge-narrative.mjs /tmp/brief.json
npm run build
node src/run-state-update.mjs
node src/deploy-briefing.mjs
node src/refresh-status.mjs
```

Tests are plain scripts, `src/*.test.mjs` and one for the Mac helper. To run them all:

```bash
npm test
python3 mac/test_open_in_profile.py
```

## What never goes in the repo

It is public. Plaintext briefing content, memory, message bodies and tokens all
stay out; `.gitignore` covers the working files. The published artefacts
(`index.html`, `new.html`, `classic.html`, `state.enc`, `imessages.enc`, `status.enc`) are AES-256-GCM
encrypted under the briefing password.
