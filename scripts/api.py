# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""The data as static JSON, for anything that is not the site (an e-paper frame reads it): public/api/

  kanji.json          every kanji, most frequent first: kanji, keyword, grade, freq
  kanji/<kanji>.json  one kanji (kanji/幕.json): its record as the site has it (src/data/kanji.json), and
                        kanji, rank    itself, and its place by frequency (1 is the most frequent)
                        tree           every part also has its name
                        words          most used first; lit is what the word's kanji say one by one (日本: sun-origin)
                        readings       most used first
  frequency.json      every kanji and how often it is used, most frequent first: {"人": 0.0138, "日": 0.0115, …}.
                      Small enough for a microcontroller: a frame draws its kanji of the day from it

uv run scripts/api.py
"""
import argparse
import json
import re
import shutil
from pathlib import Path

ROMA = dict((p[0], p[1:]) for p in (
    "あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto なna にni ぬnu ねne のno "
    "はha ひhi ふfu へhe ほho まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa ゐi ゑe をo んn "
    "がga ぎgi ぐgu げge ごgo ざza じji ずzu ぜze ぞzo だda ぢji づzu でde どdo ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo "
    "ぁa ぃi ぅu ぇe ぉo ゔvu").split())
YOON = {"ゃ": "a", "ゅ": "u", "ょ": "o"}
HAN = re.compile(r"[一-鿿々]")


def romaji(r):
    """Kana in Hepburn romaji, as src/data.ts has it."""
    s = "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in re.sub(r"[.\-]", "", r))
    out, i = "", 0
    while i < len(s):
        c, nxt = s[i], s[i + 1:i + 2]
        if c == "っ":
            n = romaji(s[i + 1:i + 3])
            out += "t" if n.startswith("ch") else n[:1]
        elif c == "ー":
            out += out[-1:]
        elif nxt in YOON:
            base = ROMA.get(c, c)
            out += (base[:-1] if base in ("shi", "chi", "ji") else base[:-1] + "y") + YOON[nxt]
            i += 1
        else:
            out += "n'" if c == "ん" and re.match("[aiueoy]", ROMA.get(nxt, "")) else ROMA.get(c, c)
        i += 1
    return out


def literal(w):
    """What the parts of a word say, from what each kanji means in it, as the site's card has it (WordRow in
    src/Card.tsx): 日本 sun-origin, with kana between kanji in romaji, 思い出 think-(i)-out; kanji there for
    their sound alone are one (sound). A word of one kanji has no parts to put together, and none."""
    senses = w.get("senses")
    if not senses or len(senses) != len(HAN.findall(w["w"])):
        return w.get("lit")
    out, k = [], 0
    for i, (part, _) in enumerate(w["furigana"]):
        if not HAN.search(part):
            if out and any(HAN.search(p) for p, _ in w["furigana"][i + 1:]):
                out.append(f"({romaji(part)})")
            continue
        for c in part:
            if HAN.match(c):
                if not (senses[k] == "(sound)" and out and out[-1] == "(sound)"):
                    out.append(senses[k])
                k += 1
    return "-".join(out) if len(senses) > 1 or w.get("special") or "(sound)" in out else w.get("lit")


def part_name(p, kanji, comps):
    name = kanji[p]["keyword"] if p in kanji else comps.get(p, {}).get("meaning", "")
    return name.split(";")[0]


def record(ch, rank, kanji, comps):
    k = kanji[ch]

    def named(node):
        if len(node["el"]) != 1:
            raise SystemExit(f"{ch}: the part {node['el']!r} is not one character")
        return {**node, "name": part_name(node["el"], kanji, comps), "kids": [named(q) for q in node["kids"]]}

    def word(w):
        w, lit = {**w}, literal(w)
        w.pop("lit", None)
        return {**w, "lit": lit} if lit else w

    return {"kanji": ch, "rank": rank, **k, "tree": named(k["tree"]),
            "readings": sorted(k["readings"], key=lambda r: -r["share"]),
            "words": [word(w) for w in sorted(k["words"], key=lambda w: -w["f"])]}


def dump(x, path):
    path.write_text(json.dumps(x, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="src/data/kanji.json")
    ap.add_argument("--out", default="public/api")
    a = ap.parse_args()

    d = json.load(open(a.data, encoding="utf-8"))
    kanji, comps = d["kanji"], d["components"]
    top = sorted(kanji, key=lambda c: -kanji[c]["freq"])
    out = Path(a.out)
    shutil.rmtree(out / "kanji", ignore_errors=True)  # a kanji no longer in the data leaves no file behind
    (out / "kanji").mkdir(parents=True)
    for i, ch in enumerate(top):
        dump(record(ch, i + 1, kanji, comps), out / "kanji" / f"{ch}.json")
    dump([{"kanji": c, "keyword": kanji[c]["keyword"], "grade": kanji[c].get("grade"), "freq": kanji[c]["freq"]} for c in top],
         out / "kanji.json")
    dump({c: kanji[c]["freq"] for c in top}, out / "frequency.json")
    size = sum(f.stat().st_size for f in (out / "kanji").iterdir())
    print(f"{len(top)} kanji in {out}/ ({size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
