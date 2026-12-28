# Action kits

An item's `action` says what {{NAME}} should do. Its `actionKit` puts what he needs for
it on the page, opened in place by a button beside the action. Give one to every
item whose action involves an event, a page, a phone number, something to copy, or
points to check. Entries in `otherDevelopments` can carry one too.

Nothing acts for him: each button opens something he confirms himself. No suggested
wording here, only facts: that belongs in the field `reply` of a step. A file or page he
only needs to open belongs in `links`, not in a kit.

| kind | needs | use for |
|---|---|---|
| `calendar_change` | `event` {title, start}, `change` {start, end, location} | an event that is wrong |
| `calendar_add` | `event` {title, start, end, location, details, account} | an agreed meeting missing from his calendars |
| `link` | `link` {label, url} | paying, printing a label, filling in a form |
| `call` | `phone` {name, number} | a matter that needs talking through |
| `checklist` | `checklist` | documents to read before signing, points for a meeting |

Any kind may add `facts` (up to 6 of {label, value}, each with a copy button: amounts,
invoice and order numbers), a `checklist` (up to 7 short lines he can tick off), and a
`label` for the button (28 characters at most).

```json
{ "kind": "calendar_change",
  "event":  { "title": "Garden planning", "start": "2027-02-08T17:30:00-05:00" },
  "change": { "start": "2027-02-08T17:00:00-05:00", "end": "2027-02-08T19:00:00-05:00" } }
```

- Copy an event's `title` and `start` exactly from `/tmp/calendar-events.json`, which
  covers the next 30 days. The merge step finds the event, its present time and where it
  can be edited. In `change` give only what differs.
- Before `calendar_add`, check that file so the event is not already there. Leave the
  kit out if no time was stated; do not guess one.
- Links and phone numbers must appear in the gathered mail or texts. If you found one
  elsewhere, such as an older signature, set `source` to say where ("their May 2 email
  signature"). The page shows it. Never supply one from memory.
