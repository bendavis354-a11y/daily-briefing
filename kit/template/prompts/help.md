# Helping {{NAME}} with the briefing

For a session in which {{NAME}} asks for something about the briefing itself. Speak plainly,
do it yourself where you can, and say in one line when it is done. The scheduled task is
called "Daily briefing"; find it with `list_triggers`. It is also at
https://claude.ai/code/routines .

## "My briefing didn't come", or something looks wrong

Look at all of this before you say anything:

1. `node src/check.mjs`. It says what is in order and what is not.
2. The task, in `list_triggers`: is it on, when does it run next, and how did `last_run` end?
   `ended_reason` and `suspension_reason` say why it stopped.
3. If the last run did not finish well, or finished without a new page, read it: `get_session`,
   then `list_events` with `kinds` `["assistant", "result"]`.
4. The connections, of what {{NAME}} chose: {{#mail}}a small `search_threads` (`newer_than:1d`). {{/mail}}{{#calendar}}A `list_events` for today. {{/calendar}}{{#drive}}A `search_files` for one file. {{/drive}}{{#texts}}For the texts, what `check.mjs` says.{{/texts}}
5. The page: `get_artifact` with `page.slug` from `person.json`.

| What you find | What to do |
| --- | --- |
| Gmail, Calendar or Drive does not answer | {{NAME}} opens https://claude.ai/customize/connectors , presses Connect again for that one, with the account {{EMAIL}}, and says "done" |
{{#texts}}| Texts are missing | See "Text messages" |
{{/texts}}| GitHub is not reachable, or runs were skipped for its sake | {{NAME}} opens https://claude.ai/connect-github and signs in again. After three days without GitHub the task turns itself off, so check that it is on |
| The task is off or on hold | Turn it on: `update_trigger`, `enabled` true. If the Claude plan ended or was paused, that comes first |
| The task is gone | Make it again, as the setup did. Its text is in the last run that worked: `list_sessions`, then the first message in `list_events` |
| The plan's limit was reached | Nothing is broken. The next run works once the limit resets |
| The run stopped to ask for permission | Tell {{NAME}} what it asked. They can answer in that session, at claude.ai/code |
| The page is gone or its slug is wrong | Write a full briefing, publish it as a new private page, and put slug and address in `person.json`: see "Change a detail" |
| A script fails | `node update.mjs --back`, then try again. If it still fails, report it: see "Report a problem" |
| The page shows it wrong | "Report a problem", with what {{NAME}} sees. If `node update.mjs` has a newer version, try that first |

When it is mended, start a run with `fire_trigger`, so today's briefing still comes. Check on
it with `send_later` after 15 minutes. Say it works only once the page has a new version.

## Report a problem

Whoever makes the briefing keeps a public list of problems and mends them for everyone.
`node src/trouble.mjs` prints what went wrong in this session and a link that opens a new entry,
filled in. If it noted nothing, use https://github.com/{{KIT}}/issues/new with a `title` that
starts with "Problem: " and a `body` of what {{NAME}} saw, in general words. Give {{NAME}} the link and say:
press the green button there, and everyone can read it. **Never put anything from their mail, texts, files,
calendar or `person.json` in it**, no names and no addresses, and never send it yourself. When it is mended, the
new version arrives by itself.

## What it reads: switching something on or off

{{NAME}} chose what is read: {{READS}}. `person.json` holds the choice under `sources` (`mail`,
`calendar`, `drive`, `texts`), and the lock refuses the rest, here too. Only {{NAME}} changes it. Never
suggest reading more unless they ask what else there is. What each one reads, what for, what keeps it safe and what it needs is in
`src/sources.mjs`. Before something is switched on, tell them those lines for it, in full, and wait for a clear yes.

1. **On, for Gmail, Calendar or Drive:** {{NAME}} opens https://claude.ai/customize/connectors , presses
   Connect for it, with {{EMAIL}}, allows what Google asks, and says "done".
2. Change `sources` to the whole new list, as in "Change a detail".
3. The task needs the same connections: {{NAME}} opens https://claude.ai/code/routines and "Daily
   briefing", opens the menu beside its name, presses **Edit**, adds it or takes it off under **Connectors** (it may
   be under **Advanced settings**) and presses **Save changes**.
4. **Text messages:** see the next part.
5. **Calendar, on:** the page may need its calendar: see "My calendar page does not work".
6. Look at it after the next run, or start one with `fire_trigger` and the text `FULL`.

What was switched off is not read from the next run on, and what is remembered from it goes: the emails, events or texts
themselves and the tasks that came from them. A story already written stays until it is over. If {{NAME}} wants all of it gone now, offer
to start afresh without any memory: {{NAME}} deletes the branch `claude/briefing` at https://github.com/OWNER/REPO/branches .

## Text messages

A Mac sends them; nothing else can. It has to have the messages itself: on the iPhone that is Settings, the name at the top, iCloud, Messages, and for
green messages Settings, Apps, Messages, Text Message Forwarding. It does not work with only an iPhone, with
Android or with WhatsApp: say so before anyone starts.

**On:** first `texts` must be among the `sources` on `main`. Then {{NAME}} does this once, on that Mac:

1. Open **Terminal**: press Command and the space bar, type `Terminal`, press Return.
2. Copy this line, paste it there and press Return. Fill in the repository, and for COMMIT the `commit` in `kit.json`. If that is
   empty, take the one from `https://raw.githubusercontent.com/{{KIT}}/main/setup/release.json`:

   ```bash
   bash -c "$(curl -fsSL https://raw.githubusercontent.com/{{KIT}}/COMMIT/setup/mac/install.sh)" texts {{KIT}} COMMIT OWNER/REPO
   ```
3. Follow what it says. It opens each page and window itself: a key on GitHub, with **Allow write access**
   ticked, and **Full Disk Access** for "Briefing Texts". It ends by saying how many messages were sent.

Give it as one line in a block of its own. Read `setup/mac/install.sh` and `setup/mac/texts.py` in the kit if they ask what it does or if it stops:
`last.json` in `~/Library/Application Support/Daily Briefing` on the Mac says why in one word, without any message.

| `check.mjs` says | What to do |
| --- | --- |
| The Mac has not sent texts for a while | It is off, asleep or offline. It sends again within the hour once it is on. If it is on, use the line above again: it finds out what is wrong and asks for nothing that still works |
| They cannot be opened | The key of the memory has changed. Use the line above again |

The Mac sends about once an hour while it is awake. For a briefing at six in the morning it should have been on the evening before.

**Off:** take `texts` out of `sources`. Within an hour the Mac takes the last messages off GitHub and sends no more. To take the
helper itself away, {{NAME}} pastes this in Terminal on that Mac and then presses **Delete** beside "Briefing texts" on the
page that opens:

```bash
bash ~/Library/Application\ Support/Daily\ Briefing/install.sh --remove
```

## Buckets, and "sort my mail again"

{{NAME}} makes and changes the buckets on the page, under **Settings**. The page keeps them in its own
private store, and each run reads them there. If {{NAME}} asks you to change them, do it in the
store: `db_get` with `page.slug`, path `choices/buckets`, then `db_write` with op `set` on that
path, the whole changed `list`, and `ifVersion` from what you read. Each bucket has `id` (keep it),
`name`, `about` (what belongs there) and `from` (addresses or `@domains` it always takes). "Sort my
mail again", or not wanting to wait for tomorrow: `fire_trigger` with the text `FULL`.

A story or a task is under the bucket its mail is in, and under each of them if it has mail in several.
If one shows up in the wrong bucket, {{NAME}} moves the message on the mail page, and the story follows at
once. What does not come from mail, such as an invitation in the calendar, shows only under "All".

What always matters and what can wait is in the same store, under `choices/wishes`, as `always`
and `never`. Nothing is ever moved or labelled in Gmail itself. If {{NAME}} wants that, say that the
briefing only reads, which is what keeps it safe.

## Ticks, tasks and projects

What {{NAME}} ticks, adds, puts off or groups into a project on the page is kept in the same store, in the
documents whose names start with `log-`. Every device shows it, and every run reads it. The page and the runs
look after those documents: never write to them yourself. If {{NAME}} asks you to add or tick something, say
where it is on the page: **Tasks**, then **Add a task**, or the box in front of it. A project starts under
**Projects**, or with **Start a project** under Tasks while there is none.

A photo, a PDF or a text file goes with a task under **Add a time, notes, a link or a photo**. If the page does not
offer photos there, or ticks do not show up on another device, see the next part. If it says there is no room left, old photos
have to go: {{NAME}} opens those tasks and takes them off. A file whose task is done goes by itself after a month.

## The page does not keep choices, ticks or photos

The page needs a private store for them and a place for files. Call `read_declaration` for `page.slug`. If
`db` or `assets` is not there, call `declare_capabilities` with the live version as `base_version` and everything
that is declared, with `"db": {}` and `"assets": {}` added. That changes nobody's access, and later versions keep
it. Then {{NAME}} reloads the page. What was ticked in that browser meanwhile is sent along by itself.

## "My calendar page does not work"

On the page, **Calendar** shows {{NAME}}'s Google Calendar and changes it when they press Save, Delete
or an answer there. The page does that itself, through the calendar connector. Find out what it says
there, then:

1. "Has to be connected again" or "is not connected": {{NAME}} opens
   https://claude.ai/customize/connectors , presses Connect for Google Calendar, with {{EMAIL}}, and
   allows what Google asks, changing events included.
2. "May not use your calendar yet" or "cannot be reached": look at `read_declaration` for `page.slug`. If
   it has no `mcp`, call `declare_capabilities` with the live version as `base_version` and everything
   that is declared, with this added. `server` is the name the calendar connector has in {{NAME}}'s
   account:
   ```json
   { "mcp": { "servers": [{ "server": "Google Calendar", "tools": ["list_calendars", "list_events", "create_event", "update_event", "delete_event", "respond_to_event"] }] } }
   ```
   What you leave out is taken away, so keep `db` and `assets`. Then {{NAME}} reloads the page, opens **Calendar**,
   presses the button there, and chooses **Allow** when Claude asks.
3. An event is missing on an iPhone or a Mac: **Settings**, then **Calendar**, on the page has the
   steps. Apple Calendar shows the events only if the Google account is added there. Events that are in
   iCloud alone cannot be shown on the page.

If {{NAME}} asks you to add, change or answer an event, say that you may not from here, and that the
calendar page does it in two presses. Never try the calendar out yourself.

## The lock

`.claude/guard.mjs` stops every tool that could send, change or delete something, and every reading that
{{NAME}} did not choose. It works
only if the task itself holds this repository, and no other. If `check.mjs` says it was off:

1. {{NAME}} opens https://claude.ai/code/routines and "Daily briefing";
2. opens the menu beside its name and presses **Edit**;
3. chooses this repository, and only this one, in the **Repository** row (it may be under
   **Advanced settings**);
4. presses **Save changes**, and says "done".

Then run it once and look again. Even without the lock the task's own text forbids all of that.

## The repository is public

Make it private at once: `gh api -X PATCH repos/OWNER/REPO -F private=true`. If that is
refused, {{NAME}} opens https://github.com/OWNER/REPO/settings , goes to the bottom, and
presses **Change visibility**, then **Change to private**. Check it. Then say plainly that
the briefing's memory, a summary of what was read for them, could be read by others until now.

## Another time, a second run, a pause, a stop

`update_trigger` does all of it. The time is `CRON_TZ={{TIME_ZONE}} 7 6 * * *`: minute, then
hour. Keep the odd minutes. For several runs a day list the hours: `7 6,12,16 * * *`. The
first of a day writes the whole briefing, and so does the first after 3:30 PM, about tomorrow;
the others add what is new. Each uses some of their Claude plan. A pause or a stop is
`enabled` false. For a pause until a date, also set a `send_later` for that day that turns it
on again.

## What it should pay attention to

The paragraph "About {{NAME}}" at the end of the task's text tells every run who they are and
what matters. Change that paragraph with `update_trigger` and leave the rest of the text word
for word. Changes to the scripts, or to how the page looks, do not last: updates replace
them. Those wishes go to whoever gave them the briefing.

## Change a detail

The name, address, time zone, pronouns, other calendars, what is read, or the page, if it is a new one.

1. `node update.mjs --kit /tmp/kit`
2. `node /tmp/kit/setup/new-person.mjs --change . '{"timezone":"America/Denver"}' /tmp/kit/release.json`
   with only what changes: `name`, `otherNames`, `email`, `timezone`, `pronouns`, `calendars`, `sources`.
   For a new page, change `page` in `person.json` by hand afterwards.
3. Commit it on a new branch, push that, and open a pull request with
   `gh api repos/OWNER/REPO/pulls -f title="…" -f head=BRANCH -f base=main`.
4. {{NAME}} opens the link, presses **Merge pull request**, then **Confirm merge**. It counts
   from the next run. For another time zone, change the task's `cron_expression` too.

If the mail address changes, everything from Google must be connected with the new account.

## Updates

They come by themselves before each run, from the project in `person.json` under `updates`.
`node update.mjs` says whether there is a new one, or why it cannot be fetched. To stop them,
change `node update.mjs` to `node update.mjs --stay` in the task's text, and back to start them.

## Remove everything

Ask once if they are sure: it cannot be undone. Then `delete_trigger`. The page:
`delete_artifact`, or they delete it at https://claude.ai/code/artifacts . The repository:
https://github.com/OWNER/REPO/settings , at the bottom, **Delete this repository**. Only
they can do that. If their Mac sends texts, take the helper away first: see "Text messages", **Off**. What was
connected can be disconnected at https://claude.ai/customize/connectors .
