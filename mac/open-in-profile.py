#!/usr/bin/env python3
"""Open a briefing link in the Chrome profile signed in to its account.

Called by "Briefing Links.app" with a briefing-open:// address:

    briefing-open://open?account=<email>&url=<https Google link>
    briefing-open://calendar?day=YYYY-MM-DD

Any web page can ask macOS to open such an address, so this accepts only Google
Mail, Calendar, Drive and Docs links and a plain date, and does nothing else.

    python3 open-in-profile.py --list    show which profile each account uses

Profiles are found by reading Chrome's own list. To override one, put
{"someone@example.org": "Profile 2"} in ~/.config/ben-briefing/chrome-profiles.json
"""
import json
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

CHROME = Path.home() / "Library/Application Support/Google/Chrome"
OVERRIDES = Path.home() / ".config/ben-briefing/chrome-profiles.json"
HOSTS = {"mail.google.com", "calendar.google.com", "drive.google.com", "docs.google.com"}


def allowed(url):
    try:
        u = urlsplit(url)
        if u.scheme != "https" or u.username or u.password or u.port:
            return False
    except ValueError:
        return False
    return u.hostname in HOSTS or (u.hostname == "www.google.com" and u.path.startswith("/calendar/"))


def parse(address):
    """('open', account, url) or ('calendar', year, month, day). Raises ValueError."""
    u = urlsplit(address)
    if u.scheme != "briefing-open":
        raise ValueError("not a briefing link")
    q = {k: v[0] for k, v in parse_qs(u.query).items()}
    action = u.netloc or u.path.strip("/")
    if action == "open":
        account, url = q.get("account", "").lower(), q.get("url", "")
        if not re.fullmatch(r"[a-z0-9._+-]+@[a-z0-9.-]+", account):
            raise ValueError("no account given")
        if not allowed(url):
            raise ValueError("only Google Mail, Calendar, Drive and Docs links can be opened")
        return ("open", account, url)
    if action == "calendar":
        m = re.fullmatch(r"(20\d\d)-(\d\d)-(\d\d)", q.get("day", ""))
        if not m or not (1 <= int(m[2]) <= 12 and 1 <= int(m[3]) <= 31):
            raise ValueError("no valid day given")
        return ("calendar", int(m[1]), int(m[2]), int(m[3]))
    raise ValueError("unknown action")


def read_json(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def profiles(chrome=CHROME, overrides=OVERRIDES):
    """{email: profile folder}. A profile's own account beats one merely added to it."""
    found = {}
    cache = read_json(chrome / "Local State").get("profile", {}).get("info_cache", {})
    for folder, info in cache.items():
        if info.get("user_name"):
            found.setdefault(info["user_name"].lower(), folder)
    for folder in cache:
        for acct in read_json(chrome / folder / "Preferences").get("account_info", []):
            if acct.get("email"):
                found.setdefault(acct["email"].lower(), folder)
    found.update({k.lower(): v for k, v in read_json(overrides).items()})
    return found


def chrome_command(account, url, found):
    # -n hands the link to the Chrome already running, which opens it as a tab
    # in that profile's window rather than starting a second copy.
    folder = found.get(account)
    if folder:
        return ["open", "-na", "Google Chrome", "--args", f"--profile-directory={folder}", url]
    chooser = f"https://accounts.google.com/AccountChooser?Email={quote(account, safe='')}&continue={quote(url, safe='')}"
    return ["open", "-a", "Google Chrome", chooser]


def calendar_commands(year, month, day):
    # Opened by macOS first: asking a closed Calendar to "activate" fails with
    # -600 when the request comes from a background app like Briefing Links.
    # It takes a moment to answer after that, so -600 and -609 (not ready yet)
    # are tried again; anything else, such as a refused permission, is reported.
    script = f"""set d to current date
set day of d to 1
set year of d to {year}
set month of d to {month}
set day of d to {day}
repeat with attempt from 1 to 20
  try
    tell application "Calendar"
      switch view to day view
      view calendar at d
    end tell
    exit repeat
  on error errorText number errorNumber
    if attempt is 20 or errorNumber is not in {{-600, -609}} then error errorText number errorNumber
    delay 0.5
  end try
end repeat"""
    return [["open", "-b", "com.apple.iCal"], ["osascript", "-e", script]]


def main(argv):
    if argv == ["--list"]:
        found = profiles()
        for email, folder in sorted(found.items()):
            print(f"    {email}  ->  {folder}")
        return 0 if found else 1
    if len(argv) != 1:
        print(__doc__)
        return 2
    try:
        request = parse(argv[0])
    except ValueError as err:
        print(f"Not opened: {err}", file=sys.stderr)
        return 1
    if request[0] == "open":
        commands = [chrome_command(request[1], request[2], profiles())]
    else:
        commands = calendar_commands(*request[1:])
    for command in commands:
        code = subprocess.run(command).returncode
        if code:
            return code
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
