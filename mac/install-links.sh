#!/bin/bash
#
# Make briefing links open in the Chrome profile signed in to their account.
#
# A web page cannot choose a Chrome profile. This installs a small app,
# "Briefing Links", that can: the page hands it a link, and it opens that link
# as a tab in the right profile. It also opens Apple Calendar on a given day.
# Nothing runs in the background, and it needs no password or special access.
#
# Usage:
#   bash mac/install-links.sh               # install or update
#   bash mac/install-links.sh --uninstall
#
set -euo pipefail

PAGE="https://bendavis354-a11y.github.io/daily-briefing/#profile-links"
PERSONAL="bendavis354@gmail.com"
ACCOUNTS=("$PERSONAL" "ben@heartspringgardens.org" "benjamin@biodynamics.com")
APP="$HOME/Applications/Briefing Links.app"
SUPPORT="$HOME/Library/Application Support/ben-briefing"
HELPER="$SUPPORT/open-in-profile.py"
LSREGISTER="/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"

[[ "$(uname)" == "Darwin" ]] || { echo "ERROR: this installs on a Mac." >&2; exit 1; }

if [[ "${1:-}" == "--uninstall" ]]; then
  "$LSREGISTER" -u "$APP" 2>/dev/null || true
  rm -rf "$APP"
  rm -f "$HELPER"
  echo "Removed. Turn off matching profiles at the bottom of the briefing page too."
  exit 0
fi
[[ $# -eq 0 ]] || { echo "ERROR: unknown option: $1" >&2; exit 2; }

PYTHON_BIN="$(command -v python3 || true)"
[[ -n "$PYTHON_BIN" ]] || { echo "ERROR: python3 not found. Run: xcode-select --install" >&2; exit 1; }

# Kept outside the repo folder: macOS may stop an app reading Documents or Desktop.
mkdir -p "$SUPPORT" "$HOME/Applications"
cp "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/open-in-profile.py" "$HELPER"

# Built and signed here first, so a failed build leaves the installed app alone.
BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT
SOURCE="$BUILD/briefing-links.applescript"
NEW_APP="$BUILD/Briefing Links.app"
# "message" is a word of the display alert command, so it cannot name a variable.
cat > "$SOURCE" <<APPLESCRIPT
on open location theURL
	try
		do shell script quoted form of "$PYTHON_BIN" & " " & quoted form of "$HELPER" & " " & quoted form of theURL
	on error errorText
		display alert "The briefing link did not open" message errorText
	end try
end open location

on run
	display alert "Briefing Links" message "This opens links from the daily briefing. There is nothing to do here."
end run
APPLESCRIPT

osacompile -o "$NEW_APP" "$SOURCE"

PLIST="$NEW_APP/Contents/Info.plist"
pb() { /usr/libexec/PlistBuddy -c "$1" "$PLIST"; }
pb "Delete :CFBundleIdentifier" 2>/dev/null || true
pb "Add :CFBundleIdentifier string com.ben.briefing-links"
pb "Delete :LSUIElement" 2>/dev/null || true
pb "Add :LSUIElement bool true"
pb "Add :CFBundleURLTypes array"
pb "Add :CFBundleURLTypes:0 dict"
pb "Add :CFBundleURLTypes:0:CFBundleURLName string Briefing link"
pb "Add :CFBundleURLTypes:0:CFBundleURLSchemes array"
pb "Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string briefing-open"
pb "Delete :NSAppleEventsUsageDescription" 2>/dev/null || true
pb "Add :NSAppleEventsUsageDescription string Opens Calendar on the day of an event in your briefing."

# Editing the plist breaks the signature osacompile made; Apple silicon refuses
# to start an app like that, so sign it again for this Mac.
codesign --force --sign - "$NEW_APP"

rm -rf "$APP"
mv "$NEW_APP" "$APP"
"$LSREGISTER" -f "$APP"

echo "==> Installed $APP"
echo "==> Chrome profiles found:"
FOUND="$("$PYTHON_BIN" "$HELPER" --list || true)"
echo "${FOUND:-    none}"
for a in "${ACCOUNTS[@]}"; do
  if ! grep -qiF -- "$a" <<<"$FOUND"; then
    echo "    NOTE: no profile is signed in to $a. Its links will ask which account to use."
  fi
done

echo "==> Opening the briefing to switch this on. Unlock it if asked."
echo "    The first link you click asks to open Briefing Links: tick 'Always allow'."
# The setting is stored by the Chrome profile that shows the page.
FOLDER="$(grep -iF -- "$PERSONAL" <<<"$FOUND" | sed 's/.*->  //' | head -1 || true)"
if [[ -n "$FOLDER" ]]; then
  open -na "Google Chrome" --args "--profile-directory=$FOLDER" "$PAGE"
else
  open -a "Google Chrome" "$PAGE"
fi
echo "    If you read the briefing in another profile, use the switch at the bottom of the page there."
