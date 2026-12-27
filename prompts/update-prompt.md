# Updating the briefing

You are here because `node src/run-kind.mjs` said `update`: today's briefing is already
written and Ben may have read it. Say what has changed since, and leave the rest alone.
Most updates change one or two stories, and many change nothing. Keep it cheap: read
only what is listed here. The CRITICAL RULES and the style rules in
`prompts/routine-prompt.md` hold here too; nothing else in that file is needed unless
this one points to it.

## 1. Read his personal mail and calendar
Call these once each. Do not read through the results; the scripts do that.
- `search_threads` with `pageSize` 50: `newer_than:2d`, then `in:sent newer_than:14d`,
  then `in:inbox newer_than:14d older_than:2d -category:promotions -category:social -category:updates`.
  Follow `nextPageToken`.
- `list_events` for `bendavis354@gmail.com`, from the start of today to 30 days ahead,
  `pageSize` 250.

Then `node src/save-connector-results.mjs --fresh`.

## 2. See what is new
```bash
CONNECTOR_MESSAGES_FILE=/tmp/connector-personal node src/run-full-briefing.mjs --update
```
Use a 10-minute timeout.
- `NOTHING NEW`: stop. Publish nothing and send nothing.
- Otherwise read `/tmp/update.md`. If it begins with READ IN FULL FIRST, call
  `get_thread` for those, run `node src/save-connector-results.mjs` (without `--fresh`),
  run the command above again and read the new file.
- `WARN … incomplete` about a personal thread matters only if the thread is in
  `/tmp/update.md`. Fetch it the same way.

## 3. Write only what is different
`/tmp/brief.json`. Every field is optional. What you do not mention stays on the page
word for word, with its sources.
```json
{
  "bottomLine": "Only if it is no longer right.",
  "items": [ "a story you rewrite, whole and under its old id, or a new one" ],
  "unaffected": ["ids of stories with new messages that change nothing in them"],
  "drop": ["ids of stories, d1-style names of notes, ids of other actions that are over"],
  "otherDevelopments": [], "otherActions": [], "setAside": [], "eventNotes": [],
  "alert": "What you are about to send to his phone, if anything. See step 5."
}
```
- An item has the same fields as in a full briefing: `id`, `title`, `account`,
  `priority`, `status`, `background`, `development`, `assessment`, `action`, `due`,
  `dueAt`, `sure`, `sources`, `steps`, `questions`, `trail`, `conversationKeys`,
  `actionKit`, `memory`. `prompts/routine-prompt.md`, "The new layout", explains them.
- Rewrite a story when a message, text or calendar change alters what is true in it or
  what Ben should do. "No reply from Cooney" is false once he has replied.
- Every story marked NEW with a message from someone else must be rewritten, dropped or
  listed in `unaffected`. The merge step checks.
- At most 6 stories. A new one may push out the least important.
- New mail that matters to no story: a line in `otherDevelopments` or an entry in
  `otherActions`. Unimportant mail needs nothing; it is listed by itself.
- Short names (e12, t3, c2, k4) are those in `/tmp/update.md`. Yesterday's mean
  something else today.
- If nothing new matters but the file lists actions as DONE, write `{}` with whatever
  `unaffected` needs: publishing it ticks them. If nothing matters and nothing is done,
  stop.

## 4. Merge, build and publish
```bash
node src/merge-narrative.mjs /tmp/brief.json   # says exactly what to fix
npm install --no-audit --no-fund               # only if node_modules is missing
npm run build
node src/run-state-update.mjs
node src/deploy-briefing.mjs
node src/refresh-status.mjs
```

## 5. Tell him only what cannot wait
Send one notification only if something new needs him before the next full briefing (7:30
AM or 4 PM): a deadline or meeting that would pass, or someone waiting on an answer
today or early tomorrow. Say what, who and by when. Write the same words in `alert`, and
do not repeat what "Already sent to his phone" lists. If the run itself failed, that is
worth one too. Otherwise send nothing: the page has it.
