#!/usr/bin/env python3
"""
Sends the text messages of the last two days from this Mac to its owner's own briefing.

    texts.py send      once an hour, by the small app that install.sh makes
    texts.py remove    takes the messages away from the briefing again

What it does, in this order, and nothing else:
  1. It reads ~/Library/Messages/chat.db and the names in Contacts. It opens both for reading only.
  2. It fetches person.json from the owner's private repository. If text messages are no longer
     chosen there, it drops what it read, removes what it sent before and stops.
  3. It leaves out messages with sign-in codes and messages from short numbers, like banks use.
  4. It scrambles the rest with the briefing's own key and puts it in the branch "texts" of that
     repository, in place of what was there before. No earlier version stays in the branch.

It talks to that one repository on GitHub and to nobody else. It uses only what comes with
Apple's own command line tools (Python 3.9 and git), so nothing has to be installed or kept up
to date for it. The result of each try is in last.json beside it, without a word of any message.
"""
import hashlib
import json
import os
import re
import secrets
import sqlite3
import subprocess
import sys
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

HOME = Path.home()
FOLDER = Path(__file__).resolve().parent
MESSAGES = HOME / "Library" / "Messages" / "chat.db"
CONTACTS = HOME / "Library" / "Application Support" / "AddressBook"
BRANCH, FILE = "texts", "texts.enc"
HOURS = 48
MOST = 4000        # characters of one message
APPLE_EPOCH = 978307200  # Apple counts from 2001


class Stop(Exception):
    """Why it could not go on, as one word for install.sh and src/check.mjs."""
    def __init__(self, why, detail=""):
        super().__init__(detail or why)
        self.why = why


# -- the repository ------------------------------------------------------------

def git(*args, data=None):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0", GIT_AUTHOR_NAME="Briefing", GIT_AUTHOR_EMAIL="briefing@localhost",
               GIT_COMMITTER_NAME="Briefing", GIT_COMMITTER_EMAIL="briefing@localhost")
    try:
        done = subprocess.run(["/usr/bin/git", "-C", str(FOLDER / "repo.git"), *args], input=data, env=env,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180)
    except subprocess.TimeoutExpired:
        raise Stop("offline", "GitHub did not answer in time")
    if done.returncode:
        said = done.stderr.decode("utf-8", "replace").strip()
        if re.search(r"read.only|marked as read", said, re.I):
            raise Stop("key-reads-only", said)
        if re.search(r"Permission denied|Repository not found|access rights", said, re.I):
            raise Stop("key-refused", said)
        if re.search(r"resolve host|timed out|unreachable|Connection|Operation not permitted", said, re.I):
            raise Stop("offline", said)
        raise Stop("github", said)
    return done.stdout


def person():
    git("fetch", "-q", "--depth", "1", "origin", "+HEAD:refs/heads/briefing")
    try:
        return json.loads(git("show", "refs/heads/briefing:person.json").decode("utf-8"))
    except (Stop, ValueError):
        raise Stop("not-a-briefing", "there is no person.json in that repository")


def put(blob):
    """One commit without a past, so the messages of earlier days do not pile up."""
    object_id = git("hash-object", "-w", "--stdin", data=blob).decode().strip()
    tree = git("mktree", data=("100644 blob %s\t%s\n" % (object_id, FILE)).encode()).decode().strip()
    commit = git("commit-tree", tree, "-m", "Text messages, scrambled").decode().strip()
    git("push", "-q", "--force", "origin", "%s:refs/heads/%s" % (commit, BRANCH))
    git("prune", "--expire=now")


def take_away():
    if git("ls-remote", "origin", "refs/heads/" + BRANCH).strip():
        git("push", "-q", "origin", ":refs/heads/" + BRANCH)


# -- reading -------------------------------------------------------------------

def open_only_to_read(file):
    conn = sqlite3.connect("file:%s?mode=ro" % urllib.parse.quote(str(file)), uri=True, timeout=20)
    conn.row_factory = sqlite3.Row
    return conn


def words_of(blob):
    """The words of a message that Messages keeps only in its own format. They follow the name of the text class."""
    data = bytes(blob or b"")
    at = data.find(b"NSString")
    if at < 0:
        return ""
    at += len(b"NSString") + 5
    if at >= len(data):
        return ""
    size, at = data[at], at + 1
    if size == 0x81:
        size, at = int.from_bytes(data[at:at + 2], "little"), at + 2
    elif size == 0x82:
        size, at = int.from_bytes(data[at:at + 4], "little"), at + 4
    return data[at:at + size].decode("utf-8", "replace")


def tidy(text):
    # The placeholder of a photo is no word.
    return "".join(c for c in str(text or "") if c == "\n" or c >= " ").replace("\ufffc", "").strip()[:MOST]


def digits(value):
    return "".join(c for c in str(value) if c.isdigit())


def contacts():
    """
    Names by the digits of a number and by address, and how that went: "ok", "closed" if the Mac
    did not let us look, or "empty" if nobody is in Contacts on this Mac.
    """
    names, ends, closed = {}, {}, False
    try:
        os.listdir(CONTACTS)
    except FileNotFoundError:
        pass
    except OSError:
        closed = True
    for file in [*CONTACTS.glob("Sources/*/AddressBook-v22.abcddb"), *CONTACTS.glob("AddressBook-v22.abcddb")]:
        try:
            conn = open_only_to_read(file)
            has = {r[1] for r in conn.execute("PRAGMA table_info(ZABCDRECORD)")}
            nickname = "ZNICKNAME" if "ZNICKNAME" in has else "NULL"
            people = {r[0]: " ".join(p.strip() for p in (r[1], r[2]) if p and p.strip()) or (r[4] or "").strip() or (r[3] or "").strip()
                      for r in conn.execute("SELECT Z_PK, ZFIRSTNAME, ZLASTNAME, ZORGANIZATION, %s FROM ZABCDRECORD" % nickname)}
            for owner, number in conn.execute("SELECT ZOWNER, ZFULLNUMBER FROM ZABCDPHONENUMBER WHERE ZFULLNUMBER IS NOT NULL"):
                if people.get(owner) and digits(number):
                    names.setdefault(digits(number), people[owner])
            for owner, address in conn.execute("SELECT ZOWNER, ZADDRESS FROM ZABCDEMAILADDRESS WHERE ZADDRESS IS NOT NULL"):
                if people.get(owner):
                    names.setdefault(address.strip().lower(), people[owner])
            conn.close()
        except sqlite3.Error:
            closed = True
    # The same number may be written with or without its country, so its end finds it too. Two
    # different numbers with the same end find nobody.
    for key, name in names.items():
        if key.isdigit() and len(key) >= 9:
            whole, had = ends.get(key[-9:], (key, name))
            one, other = whole.lstrip("0"), key.lstrip("0")
            ends[key[-9:]] = (whole, had if had == name or one.endswith(other) or other.endswith(one) else "")
    return names, {end: name for end, (_, name) in ends.items()}, "ok" if names else "closed" if closed else "empty"


def name_of(handle, book):
    names, ends = book[:2]
    if "@" in handle:
        return names.get(handle.strip().lower(), handle)
    d = digits(handle)
    return names.get(d) or (ends.get(d[-9:]) if len(d) >= 9 else "") or handle


CODE = re.compile(r"(?<![\d.,$€£#/-])(?:\d{4,8}|\d{3}[ -]\d{3}|[A-Z]{1,3}-\d{4,8})(?![\d/-]|[.,]\d)")
ABOUT_A_CODE = re.compile(r"\b(?:code|codes|passcode|password|pin|otp|2fa|verif\w*|authenticat\w*|one.time|log.?in|sign.?in|"
                          r"c[oó]digo|contrase[nñ]a|clave|kennwort|passwort|anmelde\w*|best[aä]tigungs\w*|codice|mot de passe|connexion)\b", re.I)


def stays_here(handle, text):
    """Sign-in codes, and whatever comes from a number too short to be a person's or from a sender that is only a name."""
    if CODE.search(text) and ABOUT_A_CODE.search(text):
        return True
    return bool(handle) and "@" not in handle and (len(digits(handle)) < 7 or not re.match(r"\+?[\d(]", handle))


def messages(file=MESSAGES, now=None):
    """@returns the messages, how many stay here, and for how many people there was a name"""
    now = now or datetime.now(timezone.utc)
    since = now.timestamp() - HOURS * 3600 - APPLE_EPOCH
    try:
        conn = open_only_to_read(file)
        rows = conn.execute(
            """SELECT m.ROWID AS id, m.date AS date, m.is_from_me AS mine, m.text AS text, m.attributedBody AS body, h.id AS handle,
                      COALESCE(c.chat_identifier, h.id, 'unknown') AS chat, COALESCE(c.display_name, '') AS chat_name
               FROM message m LEFT JOIN handle h ON m.handle_id = h.ROWID
               LEFT JOIN chat_message_join j ON j.message_id = m.ROWID LEFT JOIN chat c ON c.ROWID = j.chat_id
               WHERE (m.date > 1000000000000 AND m.date >= ?) OR (m.date <= 1000000000000 AND m.date >= ?)
               ORDER BY m.date""", (int(since * 1e9), int(since))).fetchall()
        conn.close()
    except sqlite3.Error as err:
        if not file.parent.exists():
            raise Stop("no-messages", "Messages has never been used on this Mac")
        raise Stop("no-permission", str(err))
    book, out, kept_back = contacts(), [], 0
    for r in rows:
        handle, chat = r["handle"] or "", r["chat"]
        text = tidy(r["text"]) or tidy(words_of(r["body"]))
        # His own answer to a short number stays here as well: the chat goes by that number.
        if stays_here(handle or ("" if chat.startswith("chat") or chat == "unknown" else chat), text):
            kept_back += 1
            continue
        at = r["date"] / 1e9 if r["date"] > 1e12 else r["date"]
        out.append({"id": r["id"], "chat_id": chat, "chat_name": r["chat_name"], "handle": handle, "sender_name": name_of(handle, book) if handle else "",
                    "is_from_me": bool(r["mine"]), "date": datetime.fromtimestamp(at + APPLE_EPOCH, timezone.utc).isoformat(timespec="seconds"), "text": text})
    people = {m["handle"]: m["sender_name"] for m in out if m["handle"]}
    return out, kept_back, {"people": len(people), "named": sum(name != handle for handle, name in people.items()), "contacts": book[2]}


# -- scrambling ----------------------------------------------------------------
# AES-256-GCM, as src/state-store.mjs opens it. Python has none of its own, and an extra
# package breaks whenever Apple renews Python. The tests check it against Node's.

def aes_tables():
    box, p, q = [0] * 256, 1, 1
    while True:
        p = p ^ (p << 1) & 0xFF ^ (0x1B if p & 0x80 else 0)
        q ^= q << 1
        q ^= q << 2
        q = (q ^ q << 4) & 0xFF
        q ^= 0x09 if q & 0x80 else 0
        box[p] = (q ^ (q << 1 | q >> 7) ^ (q << 2 | q >> 6) ^ (q << 3 | q >> 5) ^ (q << 4 | q >> 4)) & 0xFF ^ 0x63
        if p == 1:
            break
    box[0] = 0x63
    t0 = []
    for s in box:
        two = (s << 1) ^ (0x11B if s & 0x80 else 0)
        t0.append(two << 24 | s << 16 | s << 8 | two ^ s)
    turn = lambda t: [(x >> 8 | x << 24) & 0xFFFFFFFF for x in t]
    t1 = turn(t0)
    t2 = turn(t1)
    return box, t0, t1, t2, turn(t2)


BOX, T0, T1, T2, T3 = aes_tables()


def key_schedule(key):
    w, round_constant = [int.from_bytes(key[i:i + 4], "big") for i in range(0, 32, 4)], 1
    sub = lambda x: BOX[x >> 24] << 24 | BOX[x >> 16 & 255] << 16 | BOX[x >> 8 & 255] << 8 | BOX[x & 255]
    for i in range(8, 60):
        x = w[-1]
        if i % 8 == 0:
            x = sub((x << 8 | x >> 24) & 0xFFFFFFFF) ^ round_constant << 24
            round_constant <<= 1
        elif i % 8 == 4:
            x = sub(x)
        w.append(w[i - 8] ^ x)
    return w


def aes_block(w, block):
    a, b, c, d = (int.from_bytes(block[i:i + 4], "big") ^ w[i // 4] for i in range(0, 16, 4))
    for i in range(4, 56, 4):
        a, b, c, d = (T0[a >> 24] ^ T1[b >> 16 & 255] ^ T2[c >> 8 & 255] ^ T3[d & 255] ^ w[i],
                      T0[b >> 24] ^ T1[c >> 16 & 255] ^ T2[d >> 8 & 255] ^ T3[a & 255] ^ w[i + 1],
                      T0[c >> 24] ^ T1[d >> 16 & 255] ^ T2[a >> 8 & 255] ^ T3[b & 255] ^ w[i + 2],
                      T0[d >> 24] ^ T1[a >> 16 & 255] ^ T2[b >> 8 & 255] ^ T3[c & 255] ^ w[i + 3])
    last = lambda p, q, r, s, k: (BOX[p >> 24] << 24 | BOX[q >> 16 & 255] << 16 | BOX[r >> 8 & 255] << 8 | BOX[s & 255]) ^ k
    return b"".join(x.to_bytes(4, "big") for x in (last(a, b, c, d, w[56]), last(b, c, d, a, w[57]), last(c, d, a, b, w[58]), last(d, a, b, c, w[59])))


def gcm(key, iv, plain):
    """@returns the scrambled bytes, followed by the seal of 16 bytes"""
    w = key_schedule(key)
    h = int.from_bytes(aes_block(w, bytes(16)), "big")
    # h times each value of the first four bits, then of one byte, as a table for each of the 16 bytes would be slow to make.
    row, v = [0] * 256, h
    for bit in range(8):
        row[128 >> bit] = v
        v = v >> 1 ^ (0xE1 << 120 if v & 1 else 0)
    for i in range(1, 256):
        low = i & -i
        if i != low:
            row[i] = row[low] ^ row[i ^ low]
    back = []
    for i in range(256):
        x = i
        for _ in range(8):
            x = x >> 1 ^ (0xE1 << 120 if x & 1 else 0)
        back.append(x)

    def times_h(x):
        z = 0
        for i in range(16):
            z = z >> 8 ^ back[z & 255] ^ row[x >> 8 * i & 255]
        return z

    blocks = (len(plain) + 15) // 16
    stream = b"".join(aes_block(w, iv + (i + 2).to_bytes(4, "big")) for i in range(blocks))[:len(plain)]
    sealed = (int.from_bytes(plain, "big") ^ int.from_bytes(stream, "big")).to_bytes(len(plain), "big")
    y = 0
    for i in range(0, len(sealed), 16):
        y = times_h(y ^ int.from_bytes(sealed[i:i + 16].ljust(16, b"\0"), "big"))
    y = times_h(y ^ len(sealed) * 8)
    return sealed + (y ^ int.from_bytes(aes_block(w, iv + b"\0\0\0\1"), "big")).to_bytes(16, "big")


def scramble(data, password):
    salt, iv = secrets.token_bytes(16), secrets.token_bytes(12)
    key = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 250000, 32)
    return b"BAS1" + salt + iv + gcm(key, iv, json.dumps(data, ensure_ascii=False).encode("utf-8"))


# ------------------------------------------------------------------------------

def send():
    # Before the first git. Apple's python3 and git are one file under two names, and macOS goes by the
    # name used last: after a git it takes this program for git, which may not read the messages.
    try:
        read, problem = messages(), None
    except Stop as err:
        read, problem = None, err
    who = person()
    if "texts" not in (who.get("sources") or []):
        take_away()
        raise Stop("not-chosen", "text messages are not chosen for this briefing")
    if problem:
        raise problem
    found, kept_back, names = read
    put(scramble({"exportedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "windowHours": HOURS, "names": names, "messages": found}, who["memoryKey"]))
    return {"sent": len(found), "keptBack": kept_back, "names": names}


def main():
    what = sys.argv[1] if len(sys.argv) > 1 else "send"
    result = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "ok": True}
    try:
        if what == "remove":
            take_away()
        elif what == "send":
            result.update(send())
        else:
            raise SystemExit(__doc__)
    except Stop as err:
        result.update(ok=False, why=err.why, detail=str(err)[-300:])
    except Exception as err:  # its words could hold part of a message, so only its kind is kept
        result.update(ok=False, why="broken", detail=type(err).__name__)
    try:
        fresh = FOLDER / "last.json.new"
        fresh.write_text(json.dumps(result), "utf-8")
        fresh.replace(FOLDER / "last.json")
    except OSError:
        pass
    print(json.dumps(result))
    sys.exit(0 if result["ok"] else 1)


if __name__ == "__main__":
    main()
