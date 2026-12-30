#!/bin/bash
#
# Runs the new briefing's text helper the way the old one runs on this Mac, so that it can use
# the permission the old one already has. Nothing new is allowed.
#
# Needs: the new helper's folder, made by the kit's setup/mac/install.sh up to its step 2, and the
# old hourly job. It changes only the new hourly job, and puts that back if this does not work.
#
set -uo pipefail
FOLDER="$HOME/Library/Application Support/Daily Briefing"
JOBS="$HOME/Library/LaunchAgents"
OLD="$JOBS/com.ben.imessage-export.plist" LABEL="daily-briefing.texts"
JOB="$JOBS/$LABEL.plist" MACHINE="gui/$(id -u)"
stop() { printf '\n%s\n\n' "$*"; exit 1; }
result() { /usr/bin/python3 -c 'import json, sys; r = json.load(open(sys.argv[1])); print(r.get(sys.argv[2], ""))' "$FOLDER/last.json" "$1" 2>/dev/null; }
start() { launchctl bootout "$MACHINE/$LABEL" 2>/dev/null; sleep 1; launchctl bootstrap "$MACHINE" "$JOB" 2>/dev/null || launchctl load "$JOB"; }

[ "$(uname)" = Darwin ] || stop "This works only on a Mac."
[ -f "$OLD" ] || stop "The old helper is not on this Mac, so this is probably not the Mac that sends the messages now. Nothing was changed. Tell Claude: the old helper is not here."
[ -f "$FOLDER/texts.py" ] && [ -f "$FOLDER/key" ] && [ -d "$FOLDER/repo.git" ] || stop "The new helper is not on this Mac yet. Nothing was changed. Tell Claude: the new helper is not here."
python="$(/usr/bin/python3 -c 'import plistlib, sys; print(plistlib.load(open(sys.argv[1], "rb"))["ProgramArguments"][0])' "$OLD")"
[ -x "$python" ] || stop "The old helper's program was not found. Nothing was changed. Tell Claude: the program is missing."

before="$(result why) $(result detail)"
[ -f "$JOB" ] && cp "$JOB" "$FOLDER/job-before.plist"
cat > "$JOB" <<PLIST || stop "The hourly job could not be written."
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>$python</string><string>$FOLDER/texts.py</string><string>send</string></array>
<key>StartCalendarInterval</key><dict><key>Minute</key><integer>$((RANDOM % 50 + 5))</integer></dict>
</dict></plist>
PLIST
printf '\nTrying it now. This can take up to three minutes. Please leave this window open.\n'
rm -f "$FOLDER/last.json"
start
launchctl kickstart "$MACHINE/$LABEL" >/dev/null 2>&1 || launchctl start "$LABEL"
for _ in $(seq "${BRIEFING_WAIT:-180}"); do [ -f "$FOLDER/last.json" ] && break; sleep 1; done

if [ "$(result ok)" = True ]; then
  rm -f "$FOLDER/job-before.plist"
  printf '\nDONE. %s messages of the last two days were sent, scrambled, to the new briefing.\nFrom now on it happens by itself once an hour while this Mac is on. You can close this window.\n\n' "$(result sent)"
  exit 0
fi
now="$(result why) $(result detail)"
if [ -f "$FOLDER/job-before.plist" ]; then mv "$FOLDER/job-before.plist" "$JOB"; start; fi
stop "It did not work yet. Send Claude these two lines:
  before: $before
  now:    ${now:- no answer}"
