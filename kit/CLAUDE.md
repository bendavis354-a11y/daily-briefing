# The daily briefing kit

The owner of this repository made a private daily briefing and gives it to other people. Each
person has a copy in their own accounts, set up by their own Claude. This repository holds
only what those copies are made from. `README.md` says how it fits together.

The owner is not technical. Use short, plain sentences, with no code or file names. Do
everything yourself, on a branch, and leave them one thing: the green button of a pull
request. Say what pressing it does.

| When they say something like | Do this |
| --- | --- |
| "Give it to someone" | Give them the link to the setup page (`page` in `setup/project.json`). They press **Share** on it, make it open to anyone with the link, and send that |
| "Change …", "it should …" | Change `template/`, run `npm test`, and show them the result: a picture of the page from an invented person, not code. Then ask whether to try it on their own briefing first |
| "Send it to me first", "send it to everyone", "take it back", "who has what" | The skill `send-to-everyone` |
| "Someone's briefing is broken" | That person opens claude.ai/code, chooses `daily-briefing`, and writes "my briefing didn't come". Their Claude finds the cause. If a script is at fault, they send you the error's words. Mend it here and send it out |
| "My own briefing …" | That is not here. They open claude.ai/code and choose `daily-briefing` |

- **This repository is public.** Nothing about a real person belongs in it: no mail, name,
  address, key or picture of someone's page. Examples are invented.
- Never merge or push to `main` yourself: whatever is there reaches people.
- An update never replaces what is in `setup/files/`. A person gets a new version of those only
  through "Change a detail" in their own briefing. So keep what is in use working.
- Everything a copy's scheduled task relies on is listed at the end of `README.md`.
