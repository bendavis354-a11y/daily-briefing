#!/bin/bash
#
# Runs the new briefing's text helper the way the old one runs on this Mac, so that it can use
# the permission the old one already has. Nothing new is allowed.
#
# Needs: the new helper's folder, made by the kit's setup/mac/install.sh up to its step 2, and the
# old hourly job, which it only reads. It replaces the new hourly job. The Mac can hold on to the
# job it knew under a name, so this waits until that is gone, looks which program really runs, and
# takes a second name if the first one still does not work.
#
set -uo pipefail
FOLDER="$HOME/Library/Application Support/Daily Briefing"
JOBS="$HOME/Library/LaunchAgents"
OLD="$JOBS/com.ben.imessage-export.plist" MACHINE="gui/$(id -u)"
FIRST="daily-briefing.texts" SECOND="daily-briefing.messages"
WAIT="${BRIEFING_WAIT:-180}"
stop() { printf '\n%s\n\n' "$*"; exit 1; }
result() { /usr/bin/python3 -c 'import json, sys; r = json.load(open(sys.argv[1])); print(r.get(sys.argv[2], ""))' "$FOLDER/last.json" "$1" 2>/dev/null; }
runs() { launchctl print "$MACHINE/$1" 2>/dev/null | sed -n 's/^[[:space:]]*program = //p' | head -1; }
known() { launchctl print "$MACHINE/$1" >/dev/null 2>&1; }
forget() { # NAME: the job is taken off, and it is really gone
  launchctl bootout "$MACHINE/$1" 2>/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do known "$1" || return 0; sleep 1; done
  launchctl remove "$1" 2>/dev/null; sleep 2; ! known "$1"
}

[ "$(uname)" = Darwin ] || stop "This works only on a Mac."
[ -f "$OLD" ] || stop "The old helper is not on this Mac. Nothing was changed. Tell Claude: the old helper is not here."
[ -f "$FOLDER/texts.py" ] && [ -f "$FOLDER/key" ] && [ -d "$FOLDER/repo.git" ] || stop "The new helper is not on this Mac yet. Nothing was changed. Tell Claude: the new helper is not here."
python="$(/usr/bin/python3 -c 'import plistlib, sys; print(plistlib.load(open(sys.argv[1], "rb"))["ProgramArguments"][0])' "$OLD")"
[ -x "$python" ] || stop "The old helper's program was not found. Nothing was changed. Tell Claude: the program is missing."

lines=""
try() { # NAME
  local name="$1" job="$JOBS/$1.plist" gone=yes
  forget "$name" || gone=no
  /usr/bin/python3 -c 'import plistlib, random, sys
plistlib.dump({"Label": sys.argv[2], "ProgramArguments": [sys.argv[3], sys.argv[4], "send"], "StartCalendarInterval": {"Minute": random.randint(5, 54)}}, open(sys.argv[1], "wb"))' "$job" "$name" "$python" "$FOLDER/texts.py" || return 1
  rm -f "$FOLDER/last.json"
  launchctl bootstrap "$MACHINE" "$job" 2>/dev/null || launchctl load "$job" 2>/dev/null
  local program; program="$(runs "$name")"
  launchctl kickstart "$MACHINE/$name" >/dev/null 2>&1 || launchctl start "$name" 2>/dev/null
  for _ in $(seq "$WAIT"); do [ -f "$FOLDER/last.json" ] && break; sleep 1; done
  [ "$(result ok)" = True ] && return 0
  local why; why="$(result why) $(result detail)"
  lines="$lines
  $name: old one gone $gone, runs ${program:-nothing}, says ${why:- no answer}"
  return 1
}

printf '\nTrying it now. This can take a few minutes. Please leave this window open.\n'
for name in "$FIRST" "$SECOND"; do
  if try "$name"; then
    [ "$name" = "$SECOND" ] && { forget "$FIRST"; rm -f "$JOBS/$FIRST.plist"; }
    printf '\nDONE. %s messages of the last two days were sent, scrambled, to the new briefing.\nFrom now on it happens by itself once an hour while this Mac is on. You can close this window.\n\nFor Claude: %s%s\n\n' "$(result sent)" "$name" "$lines"
    exit 0
  fi
done
# Neither job got through, so neither stays. Does it work from this window at all?
for name in "$FIRST" "$SECOND"; do forget "$name"; rm -f "$JOBS/$name.plist"; done
rm -f "$FOLDER/last.json"; "$python" "$FOLDER/texts.py" send >/dev/null 2>&1
stop "The hourly job does not work yet. Send Claude these lines:$lines
  from this window: $([ "$(result ok)" = True ] && echo "sent $(result sent)" || echo "$(result why) $(result detail)")"
