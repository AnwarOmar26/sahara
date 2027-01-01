"""Build offline career clues from dcaribou/transfermarkt-datasets CSV archives (CC0).

Put players, clubs, appearances and transfers .csv.gz in output/career before running.
Years indicate recorded appearances or transfers, not full contract periods.
The existing data/careers.json entries and scripts/career-names.json aliases are preserved
so prior manual corrections and Arabic names survive regeneration; new players are appended
up to TARGET from the same snapshot.
"""
import csv, gzip, json, re, sys, unicodedata
from datetime import date
from collections import Counter, defaultdict
from pathlib import Path

root = Path(__file__).resolve().parents[1]
work = root / "output/career"
TARGET = 800


def rows(name):
    with gzip.open(work / (name + ".csv.gz"), "rt", encoding="utf8") as f:
        yield from csv.DictReader(f)


def key(s):
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if c.isalnum())


def arabic_name(name: str) -> str:
    s = unicodedata.normalize("NFKD", name)
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    s = re.sub(r"[^a-z\s'-]", "", s)
    digraphs = [
        ("tch", "تش"), ("sch", "ش"), ("sh", "ش"), ("ch", "تش"), ("th", "ث"),
        ("kh", "خ"), ("gh", "غ"), ("ph", "ف"), ("ck", "ك"), ("qu", "كو"),
        ("oo", "و"), ("ee", "ي"), ("ou", "و"), ("ai", "اي"), ("ay", "اي"),
        ("ei", "اي"), ("ey", "اي"), ("au", "او"),
    ]
    single = {
        "a": "ا", "b": "ب", "c": "ك", "d": "د", "e": "ي", "f": "ف", "g": "ج",
        "h": "ه", "i": "ي", "j": "ج", "k": "ك", "l": "ل", "m": "م", "n": "ن",
        "o": "و", "p": "ب", "q": "ك", "r": "ر", "s": "س", "t": "ت", "u": "و",
        "v": "ف", "w": "و", "x": "كس", "y": "ي", "z": "ز",
    }
    words = []
    for word in re.split(r"[\s'-]+", s):
        if not word:
            continue
        out = []
        i = 0
        while i < len(word):
            matched = False
            for latin, arabic in digraphs:
                if word.startswith(latin, i):
                    out.append(arabic)
                    i += len(latin)
                    matched = True
                    break
            if not matched:
                ch = single.get(word[i], "")
                if ch:
                    if i == 0 and word[i] in "aeiou":
                        ch = {"a": "أ", "e": "إ", "i": "إ", "o": "أ", "u": "أ"}[word[i]]
                    out.append(ch)
                i += 1
        text = "".join(out)
        text = re.sub(r"(.)\1+", r"\1", text)
        if text:
            words.append(text)
    return " ".join(words)


players = {
    p["player_id"]: p
    for p in rows("players")
    if int(p["highest_market_value_in_eur"] or 0) >= 12000000
}
names = {c["club_id"]: c["name"] for c in rows("clubs")}
apps = defaultdict(list)
if not (work / "played.json").exists():
    for a in rows("appearances"):
        if a["player_id"] in players and int(a["minutes_played"] or 0) > 0:
            apps[a["player_id"]].append([a["date"][:10], a["player_club_id"]])
    (work / "played.json").write_text(json.dumps(apps))
apps = json.loads((work / "played.json").read_text(encoding="utf8"))
moves = defaultdict(list)
for t in rows("transfers"):
    if t["player_id"] not in players:
        continue
    for side in ["from", "to"]:
        names[t[side + "_club_id"]] = t[side + "_club_name"]
    if t["transfer_date"][:10] <= "2025-12-31":
        moves[t["player_id"]].append((t["transfer_date"][:10], t["to_club_id"]))
original = json.loads((root / "data/thirty-original.json").read_text(encoding="utf8"))
stars = {
    key(a.split("(")[-1].strip(")"))
    for group in original["FOOTBALL_CAREERS"].values()
    for _, a in group
}
stars.update(["neymar", "heungminson", "andresiniesta", "paulpogba", "virgilvandijk", "philippe coutinho", "robertocarlos"])


def rank(i):
    p = players[i]
    return (
        key(p["name"]) in stars,
        int(p["highest_market_value_in_eur"] or 0) / 1000000
        + min(len(apps[i]), 600) * 0.14
        + int(p["international_caps"] or 0) * 0.25,
    )


out = []
seen = set()
for i in sorted(apps, key=rank, reverse=True):
    p = players[i]
    if not p["date_of_birth"] or not p["country_of_citizenship"]:
        continue
    games = sorted(a for a in apps[i] if a[0] < "2026")
    if not games:
        continue
    path = []
    counts = Counter(c for _, c in games)
    first, last = games[0][0], games[-1][0]
    events = sorted(moves[i])
    games = [(d, c) for d, c in games if counts[c] >= 3]
    for idx, (d, c) in enumerate(events):
        club = names.get(c, "")
        if not club or re.search(
            r"Youth|\b[UYS]\d|Yth|Jgd|Res\.|Primavera|\bII+\b|\b[BC]$|Without Club|Retired|Academy|Sub-|Juv\.|Spring|Jugend|Unknown|Under |School|U-\d|Career break|Castilla|Shakhtar-3|FC 2$",
            club,
            re.I,
        ):
            continue
        if idx + 1 < len(events) and (date.fromisoformat(events[idx + 1][0]) - date.fromisoformat(d)).days < 50:
            continue
        if first <= d <= last and counts[c]:
            continue
        if d > last and d.endswith("06-30"):
            continue
        if int(d[:4]) - int(p["date_of_birth"][:4]) < 16:
            continue
        games.append((d, c))
    for d, c in sorted(games):
        if not names.get(c) or "Castilla" in names[c]:
            continue
        if path and path[-1]["club"] == names[c]:
            continue
        path.append({"club": names[c], "year": int(d[:4])})
    signature = tuple(k["club"] for k in path)
    if len(set(signature)) < 3 or signature in seen or key(p["name"]) in seen:
        continue
    seen.add(key(p["name"]))
    seen.add(signature)
    out.append(
        dict(
            id="career-" + i,
            name=p["name"],
            country=p["country_of_citizenship"],
            born=int(p["date_of_birth"][:4]),
            position=p["position"],
            clubs=path,
        )
    )
    if len(out) == TARGET:
        break
(work / "pool.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf8")

existing_path = root / "data/careers.json"
existing = json.loads(existing_path.read_text(encoding="utf8")) if existing_path.exists() else []
existing_by_id = {p["id"]: p for p in existing}
alias_path = root / "scripts/career-names.json"
aliases = json.loads(alias_path.read_text(encoding="utf8")) if alias_path.exists() else {}
alias_values = set(aliases.values())
club_aliases = {
    "Miami": "Inter Miami", "Inter": "Inter Milan", "Man Utd": "Manchester United",
    "Paris SG": "Paris Saint-Germain", "Man City": "Manchester City", "Sporting": "Sporting CP",
    "Dortmund": "Borussia Dortmund",
}
result = []
for n, item in enumerate(out):
    preserved = existing_by_id.get(item["id"])
    if preserved:
        result.append(preserved)
        continue
    item["clubs"] = [
        {"year": c["year"], "club": club_aliases.get(c["club"], c["club"])}
        for c in item["clubs"]
    ]
    ar = aliases.get(item["name"]) or arabic_name(item["name"]) or item["name"]
    base_ar = ar
    suffix = 2
    while ar in alias_values and aliases.get(item["name"]) != ar:
        ar = f"{base_ar} {suffix}"
        suffix += 1
    aliases[item["name"]] = ar
    alias_values.add(ar)
    item["ar"] = ar
    if n < 530:
        item["level"] = "easy"
    elif n < 620:
        item["level"] = "medium"
    elif n < 710:
        item["level"] = "hard"
    else:
        item["level"] = "expert"
    result.append(item)

if len(result) != TARGET:
    raise SystemExit(f"Expected {TARGET} career cards, found {len(result)}")
if len({p["id"] for p in result}) != TARGET or len({key(p["name"]) for p in result}) != TARGET:
    raise SystemExit("Duplicate career card id or player name")
for card in result:
    if not card.get("ar") or not re.search(r"[\u0621-\u064a]", card["ar"]):
        raise SystemExit("Missing Arabic name for " + card["name"])
(alias_path).write_text(json.dumps(aliases, ensure_ascii=False, indent=2) + "\n", encoding="utf8", newline="\n")
(root / "data/careers.json").write_text(
    "[\n" + ",\n".join(json.dumps(p, ensure_ascii=False) for p in result) + "\n]\n",
    encoding="utf8",
    newline="\n",
)
print(f"Wrote {len(result)} career cards and {len(aliases)} aliases")
