#!/bin/bash
#
# Lets a Mac send its owner's text messages to their own daily briefing, once an hour.
#
#   install.sh KIT VERSION BRIEFING     KIT and BRIEFING are GitHub projects as "owner/name".
#                                       KIT is where this file comes from, VERSION the commit.
#   install.sh --remove                 takes everything away again
#
# It makes one folder, one small app and one hourly job, all in the person's own account, and
# never asks for the Mac's password. What is read and sent is described in texts.py.
#
#   ~/Library/Application Support/Daily Briefing    the helper, its key to that one project
#   ~/Applications/Briefing Texts.app               the only thing that gets Full Disk Access
#   ~/Library/LaunchAgents/daily-briefing.texts.plist
#
set -uo pipefail

FOLDER="$HOME/Library/Application Support/Daily Briefing"
APP="$HOME/Applications/Briefing Texts.app"
LABEL="daily-briefing.texts"
JOB="$HOME/Library/LaunchAgents/$LABEL.plist"
MACHINE="gui/$(id -u)"
# The key github.com shows, as GitHub publishes it. Without it a stranger in between could pose as GitHub.
GITHUB="[ssh.github.com]:443 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl"

say() { printf '\n%s\n' "$*"; }
stop() { printf '\n%s\n\n' "$*" >&2; exit 1; }
# The answers come from the person, also when this file itself was piped in.
wait_for_return() { printf '\n%s ' "$1"; read -r _ < "${BRIEFING_TTY:-/dev/tty}" || stop "Please run this in the Terminal app."; }

if [ "${1:-}" = "--remove" ]; then
  launchctl bootout "$MACHINE/$LABEL" 2>/dev/null
  rm -f "$JOB"
  if [ -f "$FOLDER/texts.py" ]; then
    python3 "$FOLDER/texts.py" remove >/dev/null || say "The last messages could not be taken off GitHub. Tell Claude: remove my text messages."
    [ -f "$FOLDER/project" ] && open "https://github.com/$(cat "$FOLDER/project")/settings/keys"
  fi
  rm -rf "$APP" "$FOLDER"
  say "Done. This Mac no longer sends any messages, and the helper is gone."
  echo "In the browser, press Delete beside \"Briefing texts\". The key it names no longer exists on this Mac."
  exit 0
fi

KIT="${1:-}" VERSION="${2:-}" BRIEFING="${3:-}"
for name in "$KIT" "$BRIEFING"; do [[ "$name" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]] || stop "This line is not complete. Copy it again from Claude, all of it."; done
[[ "$VERSION" =~ ^[0-9a-f]{40}$ ]] || stop "This line is not complete. Copy it again from Claude, all of it."
[ "$(uname)" = Darwin ] || stop "This works only on a Mac."

say "This lets your daily briefing read your text messages.
It takes about five minutes. You can close this window at any time and start again later."

# 1. Apple's own tools, which hold Python and git.
if ! xcode-select -p >/dev/null 2>&1; then
  xcode-select --install >/dev/null 2>&1
  say "Step 1 of 4. A window from Apple asks to install \"command line developer tools\". Press Install and wait until it says it is done."
  until xcode-select -p >/dev/null 2>&1; do wait_for_return "When it is done, press the Return key here."; done
fi
/usr/bin/python3 -c 'import sqlite3' 2>/dev/null && /usr/bin/git --version >/dev/null 2>&1 || stop "Apple's tools do not work yet. Restart the Mac and run this line again."
say "Step 1 of 4 is done: Apple's tools are here."

# 2. The helper, and a key that opens only this person's briefing.
umask 077
mkdir -p "$FOLDER" "$HOME/Applications" "$HOME/Library/LaunchAgents" || stop "The folder for the helper could not be made."
cd "$FOLDER" || exit 1
for file in texts.py install.sh; do
  curl -fsSL "${BRIEFING_FROM:-https://raw.githubusercontent.com/$KIT/$VERSION/setup/mac}/$file" -o "$file.new" && mv "$file.new" "$file" || stop "The helper could not be fetched. Check the internet connection and run this line again."
done
echo "$BRIEFING" > project
[ -f key ] || ssh-keygen -q -t ed25519 -N "" -C "Briefing texts" -f key || stop "The key could not be made."
echo "$GITHUB" > known_hosts
[ -d repo.git ] || /usr/bin/git init -q --bare repo.git
# ssh takes a space in this one setting for the start of a second file, so the name stands in marks of its own.
/usr/bin/git -C repo.git config core.sshCommand "ssh -i '$FOLDER/key' -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=yes -o UserKnownHostsFile='\"$FOLDER/known_hosts\"' -F /dev/null"
/usr/bin/git -C repo.git config remote.origin.url "${BRIEFING_URL:-ssh://git@ssh.github.com:443/$BRIEFING.git}"

ask_for_key() {
  pbcopy < key.pub
  open "https://github.com/$BRIEFING/settings/keys/new"
  say "Step 2 of 4. A GitHub page has opened. It gives this Mac a key to your briefing's folder, and to nothing else.
   1. Title: write  Briefing texts
   2. Key: click in the big box and press Command and V. The key is already copied.
   3. Tick the box \"Allow write access\".
   4. Press the green button \"Add key\".
If the page says 404, sign in to GitHub first, with the account your briefing is in."
  wait_for_return "When that is done, press the Return key here."
}
until said="$(/usr/bin/git -C repo.git ls-remote -q origin HEAD 2>&1)"; do
  # Only a key that is missing is asked for. Anything else would open that page again and again.
  grep -qiE 'Permission denied|Repository not found' <<< "$said" || stop "GitHub could not be reached. Check the internet connection and run this line again. If it stays like this, tell Claude: $(grep -v '^ *$' <<< "$said" | head -1)"
  [ "${asked:-}" ] && say "GitHub does not accept the key yet. Please look at the four points again."
  asked=1; ask_for_key
done
say "Step 2 of 4 is done: the key works."

# 3. A small app of its own, so that only it is allowed to read the messages, not every program on the Mac.
make_app() {
  rm -rf "$APP"
  # Its only line: run the helper, and keep the Mac awake for as long as that takes.
  osacompile -o "$APP" -e "do shell script \"/usr/bin/caffeinate -i /usr/bin/python3 \" & quoted form of \"$FOLDER/texts.py\" & \" send >/dev/null 2>&1 || true\"" 
}
# A new app would need the permission again, so the one that is there stays.
if [ ! -d "$APP" ]; then
  make_app || stop "The small app could not be made."
  # Without a picture in the Dock each hour. That change breaks the app's seal, so it is sealed again, or made anew without the change.
  { plutil -replace LSUIElement -bool true "$APP/Contents/Info.plist" && codesign --force --sign - "$APP"; } >/dev/null 2>&1 || make_app || stop "The small app could not be made."
fi
cat > "$JOB" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>$APP/Contents/MacOS/applet</string></array>
<key>StartCalendarInterval</key><dict><key>Minute</key><integer>$((RANDOM % 50 + 5))</integer></dict>
</dict></plist>
PLIST
launchctl bootout "$MACHINE/$LABEL" 2>/dev/null
launchctl bootstrap "$MACHINE" "$JOB" || launchctl load "$JOB" || stop "The hourly job could not be started."

# Asks the job itself to run, because only then the permission of the app counts.
try_it() {
  rm -f last.json
  launchctl kickstart -k "$MACHINE/$LABEL" >/dev/null 2>&1 || launchctl start "$LABEL"
  for _ in $(seq "${BRIEFING_WAIT:-120}"); do [ -f last.json ] && break; sleep 1; done
  why="$(/usr/bin/python3 -c 'import json; r = json.load(open("last.json")); print("" if r["ok"] else r["why"])' 2>/dev/null || echo silent)"
}

# 4. The permission, and the first messages.
say "Trying it once. This can take a minute."
try_it
while [ -n "$why" ]; do
  case "$why" in
    no-permission|silent)
      open "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"
      open -R "$APP"
      say "Step 3 of 4. The Mac asks you to allow the helper to read your messages. Two windows have opened.
   1. One window shows a list called \"Full Disk Access\". The other shows \"Briefing Texts\".
   2. Drag \"Briefing Texts\" into the list. Or press the + below the list and choose it in the folder Applications in your home folder.
   3. Make sure the switch beside it is on.
This permission would allow reading every file on the Mac. The helper reads only Messages and Contacts." ;;
    key-reads-only)
      open "https://github.com/$BRIEFING/settings/keys"
      say "The key on GitHub may only read. Press Delete beside \"Briefing texts\" on the page that opened. Then we add it again, this time with the tick."
      wait_for_return "When it is deleted, press the Return key here."; ask_for_key ;;
    key-refused) ask_for_key ;;
    no-messages) stop "Messages has never been used on this Mac. Open the Messages app, sign in, wait until your messages are there, and run this line again." ;;
    not-chosen) stop "Text messages are not switched on for your briefing yet. Tell Claude: read my text messages too. Then run this line again." ;;
    not-a-briefing) stop "Your briefing's folder on GitHub is not ready yet. Finish the setup with Claude first, then run this line again." ;;
    offline) say "GitHub cannot be reached. Please check the internet connection." ;;
    *) stop "Something went wrong ($why). Tell Claude exactly that word." ;;
  esac
  [[ "$why" = key-re* ]] || wait_for_return "When that is done, press the Return key here."
  say "Trying it again."
  try_it
done
say "Step 3 of 4 is done: the helper can read your messages."

# Without names the briefing can only show numbers, so it is said here and not found out later.
names() { /usr/bin/python3 -c '
import json, sys
n = json.load(open("last.json")).get("names") or {}
people, named = n.get("people", 0), n.get("named", 0)
bad = people > 0 and named * 2 < people
print({"bad": "yes" if bad or n.get("contacts") == "closed" else "", "says": "I found names for %d of the %d people in them." % (named, people) if people else ""}[sys.argv[1]])' "$1" 2>/dev/null; }
if [ "$(names bad)" ]; then
  curl -fsSL "${BRIEFING_FROM:-https://raw.githubusercontent.com/$KIT/$VERSION/setup/mac}/contacts.html" -o contacts.html && open contacts.html
  open "x-apple.systempreferences:com.apple.Internet-Accounts-Settings.extension" 2>/dev/null || open "x-apple.systempreferences:com.apple.preferences.internetaccounts" 2>/dev/null
  say "One more thing. $(names says)
For the others your briefing would only show a phone number: the contacts of your phone are not on this Mac yet.
A page has opened that shows with pictures how to switch them on. In short:
   1. In the window Internet Accounts, press iCloud. Do you keep your contacts in Google? Then press Google.
   2. Switch on Contacts."
  wait_for_return "Wait a minute after that, then press the Return key here. You can also press it now and do this later."
  try_it
fi
say "Step 4 of 4 is done: $(/usr/bin/python3 -c 'import json; print(json.load(open("last.json")).get("sent", 0))') messages of the last two days were sent, scrambled, to your own briefing.
$(names says) It looks again every hour.

You can close this window. From now on it happens by itself once an hour while the Mac is on.
To end it, tell Claude: stop reading my text messages."
