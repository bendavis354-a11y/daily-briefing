#!/bin/bash
#
# Is this the Mac that sends the text messages now, and what may read them here?
# It changes nothing that stays: it reads the old helper's log and starts one job that opens the
# messages, counts them, and goes away again. It shows no message, name, number or key.
#
set -uo pipefail
OLD="$HOME/Library/LaunchAgents/com.ben.imessage-export.plist"
LOG="$HOME/Library/Logs/ben-briefing/export.log"
APP="$HOME/Applications/Briefing Texts.app"
LABEL="daily-briefing.check" MACHINE="gui/$(id -u)"
[ "$(uname)" = Darwin ] || { echo "This works only on a Mac."; exit 1; }
T="$(mktemp -d)" || exit 1
clean() { launchctl bootout "$MACHINE/$LABEL" 2>/dev/null; rm -rf "$T"; }
trap clean EXIT

cat > "$T/look.py" <<'PY'
import os, sqlite3, sys, urllib.parse
try:
    c = sqlite3.connect("file:%s?mode=ro" % urllib.parse.quote(os.path.expanduser("~/Library/Messages/chat.db")), uri=True)
    said = "yes, %d messages" % c.execute("SELECT COUNT(*) FROM message").fetchone()[0]
except Exception as err:
    said = "no, " + str(err)
said += " (%s)" % os.path.realpath(sys.executable)
open(sys.argv[1] + ".new", "w").write(said)
os.rename(sys.argv[1] + ".new", sys.argv[1])
PY
by_itself() { # PROGRAM: as an hourly job would, not as this window
  rm -f "$T/said"
  /usr/bin/python3 -c 'import plistlib, sys; plistlib.dump({"Label": sys.argv[2], "ProgramArguments": sys.argv[3:]}, open(sys.argv[1], "wb"))' "$T/job.plist" "$LABEL" "$1" "$T/look.py" "$T/said"
  launchctl bootstrap "$MACHINE" "$T/job.plist" 2>/dev/null || launchctl load "$T/job.plist" 2>/dev/null
  launchctl kickstart "$MACHINE/$LABEL" >/dev/null 2>&1 || launchctl start "$LABEL"
  for _ in $(seq "${BRIEFING_WAIT:-30}"); do [ -f "$T/said" ] && break; sleep 1; done
  launchctl bootout "$MACHINE/$LABEL" 2>/dev/null
  cat "$T/said" 2>/dev/null || echo "no answer"
}

last="$(grep -E 'Done\. (Published|Uploaded)' "$LOG" 2>/dev/null | tail -1)"
wrote="there is no log"; [ -f "$LOG" ] && wrote="log is $(( ($(date +%s) - $(/usr/bin/python3 -c 'import os, sys; print(int(os.path.getmtime(sys.argv[1])))' "$LOG")) / 60 )) minutes old"
lately="$(/usr/bin/python3 - "$LOG" <<'PY'
import datetime, re, sys
try:
    done = [l for l in open(sys.argv[1], errors="replace") if re.search(r"Done\. (Published|Uploaded)", l)]
    at = datetime.datetime.fromisoformat(re.search(r"\d{4}-\d\d-\d\dT[\d:]+(?:[+-]\d\d:\d\d)?", done[-1]).group())
    at = at if at.tzinfo else at.astimezone()
    print("yes" if datetime.datetime.now(datetime.timezone.utc) - at < datetime.timedelta(hours=3) else "no")
except Exception:
    print("no")
PY
)"
program="$(/usr/bin/python3 -c 'import plistlib, sys; print(plistlib.load(open(sys.argv[1], "rb"))["ProgramArguments"][0])' "$OLD" 2>/dev/null)"

if [ "$lately" = yes ]; then printf '\nThis IS the Mac that sends the messages now.\n'; else printf '\nThis is NOT the Mac that sends the messages now.\n'; fi
echo
echo "Please send Claude the lines from here on:"
echo "  sends now: $lately"
echo "  last sent: ${last:-never}"
echo "  $wrote, macOS $(sw_vers -productVersion 2>/dev/null)"
echo "  old program: ${program:-none}"
[ -n "$program" ] && echo "  it may read: $(by_itself "$program")"
echo "  this window may read: $(/usr/bin/python3 "$T/look.py" "$T/here" 2>/dev/null; cat "$T/here" 2>/dev/null)"
echo "  app: $(codesign -dv "$APP" 2>&1 | grep -E '^(Identifier|Signature)' | tr '\n' ' ')"
echo
