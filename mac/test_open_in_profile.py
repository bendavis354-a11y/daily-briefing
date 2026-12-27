"""Checks for the Mac link helper. Run: python3 mac/test_open_in_profile.py"""
import importlib.util
import json
import tempfile
from pathlib import Path
from urllib.parse import quote

spec = importlib.util.spec_from_file_location("h", Path(__file__).with_name("open-in-profile.py"))
h = importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)


def refused(address):
    try:
        h.parse(address)
    except ValueError:
        return True
    return False


def link(url, account="ben@example.org"):
    return f"briefing-open://open?account={quote(account)}&url={quote(url, safe='')}"


GMAIL = "https://mail.google.com/mail/u/?authuser=ben%40example.org#all/1a2b"
assert h.parse(link(GMAIL)) == ("open", "ben@example.org", GMAIL)
assert h.parse("briefing-open://calendar?day=2027-02-08") == ("calendar", 2027, 2, 8)
assert not refused(link("https://www.google.com/calendar/event?eid=x"))

for bad in ["http://mail.google.com/", "https://mail.google.com.evil.com/", "https://evil.com/?mail.google.com",
            "https://mail.google.com@evil.com/", "https://www.google.com/search?q=x", "file:///etc/passwd",
            "javascript:alert(1)", "--load-extension=/tmp/x", "https://mail.google.com:8443/"]:
    assert refused(link(bad)), bad
assert refused(link(GMAIL, "--profile-directory=x"))
assert refused("briefing-open://calendar?day=2027-13-04")
assert refused('briefing-open://calendar?day=2027-02-08"')
assert refused("briefing-open://run?cmd=ls") and refused("https://mail.google.com/")

with tempfile.TemporaryDirectory() as d:
    chrome = Path(d)
    (chrome / "Local State").write_text(json.dumps({"profile": {"info_cache": {
        "Default": {"user_name": "Me@gmail.com"}, "Profile 1": {"user_name": "ben@example.org"}, "Profile 2": {"user_name": ""}}}}))
    for folder, emails in {"Default": ["me@gmail.com", "ben@example.org"], "Profile 1": [], "Profile 2": ["b@bda.org"]}.items():
        (chrome / folder).mkdir()
        (chrome / folder / "Preferences").write_text(json.dumps({"account_info": [{"email": e} for e in emails]}))
    over = chrome / "over.json"
    got = h.profiles(chrome, over)
    assert got == {"me@gmail.com": "Default", "ben@example.org": "Profile 1", "b@bda.org": "Profile 2"}, got
    over.write_text(json.dumps({"B@bda.org": "Profile 9"}))
    assert h.profiles(chrome, over)["b@bda.org"] == "Profile 9"
    assert h.profiles(chrome / "missing", over / "x") == {}
    assert h.chrome_command("ben@example.org", GMAIL, got)[-2:] == ["--profile-directory=Profile 1", GMAIL]
    assert "AccountChooser?Email=who%40x.org" in h.chrome_command("who@x.org", GMAIL, got)[-1]

# Calendar may be closed: macOS opens it before the script talks to it, and the
# script waits for it to answer instead of giving up on the first -600.
first, then = h.calendar_commands(2027, 1, 4)
assert first == ["open", "-b", "com.apple.iCal"] and then[0] == "osascript"
assert "activate" not in then[-1] and "{-600, -609}" in then[-1]
assert "set year of d to 2027\nset month of d to 1\nset day of d to 4\n" in then[-1]

# AppleScript will not compile "message" as a variable: display alert owns it.
installer = Path(__file__).with_name("install-links.sh").read_text(encoding="utf-8")
assert "on error message" not in then[-1] + installer and "message message" not in installer
# The working app is only replaced once the new one is built and signed.
assert installer.index("osacompile -o") < installer.index("codesign --force") < installer.index('mv "$NEW_APP" "$APP"')

ran = []
codes = iter([0, 0, 1])
h.subprocess = type("S", (), {"run": staticmethod(lambda c: ran.append(c[0]) or type("R", (), {"returncode": next(codes)}))})
assert h.main(["briefing-open://calendar?day=2027-01-04"]) == 0 and ran == ["open", "osascript"]
assert h.main(["briefing-open://calendar?day=2027-01-04"]) == 1 and ran[2:] == ["open"]

print("All link helper checks passed.")
