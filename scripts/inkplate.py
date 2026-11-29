# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow", "fonttools"]
# ///
"""A kanji's card for an e-paper frame, drawn from its record in the API (scripts/api.py): a reference, for the
Inkplate 5 V2 (1280x720, eight greys) and to start from for another display. It is no part of the build: a frame
fetches the record and draws the card itself, in this layout.

Left: the kanji, and under it its parts, each with its own parts under it. Right: the keyword, the readings,
and the most used words, each with its reading above it and, beside it, its meaning over what its kanji say
one by one.

uv run scripts/inkplate.py 幕 月 [--api https://p.migdal.pl/kanly/api] [--out cards]
    writes cards/幕.png and cards/月.png; --api public/api reads the records built here (pnpm api)
"""
import argparse
import functools
import itertools
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

W, H = 1280, 720
S = W / 960  # layout is written in 960-wide design units
INK, MUTED, LIGHT, PAPER = 0, 110, 146, 255
LEVELS = 8  # Inkplate 3-bit mode: 8 shades


def u(v):
    return round(v * S)


# ---- fonts ---------------------------------------------------------------------

RAW = Path(__file__).resolve().parent.parent / "data/raw/fonts"
GF = "https://github.com/google/fonts/raw/5026800714d07231937d92eb4cceabf06e05d74e/ofl/"
FONTS = {  # free fonts, so the card is the same on every computer
    "NotoSansJP.ttf": GF + "notosansjp/NotoSansJP%5Bwght%5D.ttf",
    "NunitoSans.ttf": GF + "nunitosans/NunitoSans%5BYTLC,opsz,wdth,wght%5D.ttf",
    # parts that are no Japanese character, in the same design: 业 习 龶 … and, beyond the first plane, 𠂇 𧘇 𢆉 …
    "NotoSansSC.ttf": GF + "notosanssc/NotoSansSC%5Bwght%5D.ttf",
    "PlangothicP1.ttf": "https://github.com/Fitzgerald-Porthmouth-Koenigsegg/Plangothic_Project/releases/download/V2.9.5795/PlangothicP1-Regular.ttf",
}
LATIN, CJK = "NunitoSans.ttf", ("NotoSansJP.ttf", "NotoSansSC.ttf", "PlangothicP1.ttf")


def fetch_fonts():
    RAW.mkdir(parents=True, exist_ok=True)
    for name, url in FONTS.items():
        if not (RAW / name).exists():
            urllib.request.urlretrieve(url, RAW / name)


@functools.cache
def font(name, px, style):
    f = ImageFont.truetype(str(RAW / name), px)
    if name != "PlangothicP1.ttf":  # the others have a weight axis
        f.set_variation_by_name(style)
    return f


@functools.cache
def has(name):
    return frozenset(TTFont(RAW / name, lazy=True).getBestCmap())


@functools.cache
def face(c):
    """The first CJK font that has the character."""
    return next((n for n in CJK if ord(c) in has(n)), CJK[0])


def jp(size, c=None):
    """Japanese text; with c, the font for that one character, which may be in none of the Japanese ones."""
    return font(face(c) if c else CJK[0], u(size), "Regular")


def lat(size, bold=False):
    return font(LATIN, u(size), "SemiBold" if bold else "Regular")


CJK_FROM = 0x2E80  # from here on a character is Japanese, whatever text it stands in


def spans(s, f):
    """The text as (piece, font). The Latin font has no Japanese, and a meaning may quote some (月に一度):
    that is set in the Japanese font."""
    if Path(f.path).name != LATIN:
        return [(s, f)]
    return [("".join(piece), font(CJK[0], f.size, "Regular") if cjk else f)
            for cjk, piece in itertools.groupby(s, lambda c: ord(c) >= CJK_FROM)]


def text_w(d, s, f):
    return sum(d.textlength(t, font=g) for t, g in spans(s, f))


def draw_text(d, x, base, s, f, fill):
    """From x on a baseline; returns where it ends."""
    for t, g in spans(s, f):
        d.text((x, base), t, font=g, fill=fill, anchor="ls")
        x += d.textlength(t, font=g)
    return x


# A line is a list of (text, font, fill) runs drawn on one baseline.
# Its box is measured from the ink of the fonts it uses, not from line gaps.
@functools.cache
def extent(f):
    """(up, down): ink above and below the baseline, for the script the font is used for."""
    x0, y0, x1, y1 = f.getbbox("Hgy" if Path(f.path).name == LATIN else "漢あ", anchor="ls")
    return -y0, y1


def line_box(runs):
    ups, downs = zip(*(extent(f) for _, f, _ in runs)) if runs else ((0,), (0,))
    return max(ups), max(downs)


def runs_w(d, runs):
    return sum(text_w(d, t, f) for t, f, _ in runs)


def draw_line(d, x, base, runs):
    for t, f, fill in runs:
        x = draw_text(d, x, base, t, f, fill)
    return x


class Stack:
    """Boxes placed top-down: each block reserves its ink height plus a gap."""
    def __init__(self, d, x, y):
        self.d, self.x, self.y = d, x, y

    def line(self, runs, gap_before=0):
        up, down = line_box(runs)
        self.y += gap_before
        base = self.y + up
        draw_line(self.d, self.x, base, runs)
        self.y = base + down
        return base


# ---- the tree of parts -----------------------------------------------------------

STROKES = set("丿丨丶亅乙㇒㇏乚")


def parts_tree(k, deep):
    """The kanji's parts; with deep, under each part its own, when it has two or more that are not single
    strokes (so a radical form such as 彳, which KanjiVG splits into 亻 and a stroke, stays whole)."""
    return [(p, p["kids"] if deep and sum(q["el"] not in STROKES for q in p["kids"]) >= 2 else [])
            for p in k["tree"]["kids"]]


def node(d, p, s):
    """A part as it stands in the tree: its glyph, and under it its name on one line or two."""
    el, name = p["el"], p["name"]
    g, lf = jp(34 * s, el), lat(17 * s)
    words, lines = name.split(), None
    if text_w(d, name, lf) > u(66 * s) and len(words) > 1:
        cut = min(range(1, len(words)), key=lambda i: max(text_w(d, " ".join(words[:i]), lf), text_w(d, " ".join(words[i:]), lf)))
        lines = [" ".join(words[:cut]), " ".join(words[cut:])]
    lines = lines or [name]
    gh, lh = u(34 * s), u(20 * s)
    return {"el": el, "g": g, "lf": lf, "lines": lines, "gh": gh, "lh": lh,
            "w": max(text_w(d, el, g), *(text_w(d, l, lf) for l in lines)),
            "h": gh + u(3 * s) + lh * len(lines)}


SUB = .82  # the parts of a part are set smaller than the part


def tree_layout(d, k, lw):
    """The largest tree that fits the column: with the parts of parts if it can, smaller if it must."""
    for deep, s in [(True, 1), (True, .9), (True, .8), (False, 1), (False, .9), (False, .8), (False, .7), (False, .6)]:
        tree = parts_tree(k, deep)
        if deep and not any(kids for _, kids in tree):
            continue
        gap, gap1 = u(10 * s), u(26 * s)
        items = []
        for part, kids in tree:
            p, ks = node(d, part, s), [node(d, q, s * SUB) for q in kids]
            kw = sum(n["w"] for n in ks) + gap * (len(ks) - 1) if ks else 0
            items.append((p, ks, max(p["w"], kw), kw))
        total = sum(it[2] for it in items) + gap1 * (len(items) - 1)
        if total <= lw:
            break
    return items, total, s, gap, gap1


def draw_node(d, n, cx, top):
    d.text((cx, top + n["gh"] * .88), n["el"], font=n["g"], fill=INK, anchor="ms")
    for i, line in enumerate(n["lines"]):
        d.text((cx, top + n["gh"] + n["lh"] * (i + .85)), line, font=n["lf"], fill=MUTED, anchor="ms")


def draw_tree(d, k, cx, lw, bottom):
    """The parts in a row under the kanji, and under a part its own parts, set smaller. There are no lines:
    where a part stands says what it is a part of, and lines would take the kanji's room. Returns the top of the tree's box."""
    items, total, s, gap, gap1 = tree_layout(d, k, lw)
    h1 = max(p["h"] for p, *_ in items)
    h2 = max((n["h"] for _, ks, *_ in items for n in ks), default=0)
    y2 = bottom - h2
    y1 = y2 - u(8 * s) - h1 if h2 else bottom - h1
    x = cx - total / 2
    for p, ks, span, kw in items:
        pc = x + span / 2
        draw_node(d, p, pc, y1)
        kx = pc - kw / 2
        for n in ks:
            draw_node(d, n, kx + n["w"] / 2, y2)
            kx += n["w"] + gap
        x += span + gap1
    return y1 - u(12)


# ---- the card -----------------------------------------------------------------------

def render(k):
    """The card of a kanji, from its record in the API."""
    ch = k["kanji"]
    im = Image.new("L", (W, H), PAPER)
    d = ImageDraw.Draw(im)
    M = u(30)                   # outer margin
    x0, xr = u(440), W - M      # right column

    # left box: the kanji, and under it its parts
    lw = x0 - u(30) - M
    cx = M + lw / 2
    area = H - M
    if k["tree"]["kids"]:
        area = draw_tree(d, k, cx, lw, H - M)
    big = jp(min(360, (area - M) / S))
    bb = d.textbbox((0, 0), ch, font=big)
    cy = (M + area) / 2
    d.text((cx - (bb[0] + bb[2]) / 2, cy - (bb[1] + bb[3]) / 2), ch, font=big, fill=INK)

    st = Stack(d, x0, M)

    # header box: keyword left, rank and grade right on the same baseline
    meta = f"#{k['rank']}" + (f"  grade {k['grade']}" if k.get("grade") else "")
    room = xr - x0 - text_w(d, meta, lat(18)) - u(20)
    size = 44
    while text_w(d, k["keyword"], lat(size, bold=True)) > room and size > 24:
        size -= 2
    base = st.line([(k["keyword"], lat(size, bold=True), INK)])
    d.text((xr, base), meta, font=lat(18), fill=MUTED, anchor="rs")

    # other meanings
    if k.get("also"):
        st.line([(", ".join(k["also"][:4]), lat(22), MUTED)], gap_before=u(16))

    # readings, one line, share after each
    # (the record has the most used first; those that do not fit the line are left out)
    runs = []
    for r in k["readings"]:
        if r["share"] < 0.02:
            continue
        stem, _, oku = r["r"].partition(".")
        one = [(stem, jp(30), INK)] + ([(oku, jp(30), MUTED)] if oku else [])
        one.append((f" {round(100 * r['share'])}%", lat(18), MUTED))
        if runs and runs_w(d, runs + one) > xr - x0:
            break
        runs += one + [(" " * 5, lat(18), MUTED)]
    st.line(runs, gap_before=u(22))

    # words box, anchored to the bottom: a word with its reading above it, as furigana; beside it, level with its
    # top, its meaning, and under the meaning, lighter, on the word's baseline, what the word's kanji say one by
    # one (日本: sun-origin). All meanings start in one column.
    fw, ff = jp(42), jp(19)
    (fu, fd), (wu, wd) = extent(ff), extent(fw)
    row, gap = fu + fd + u(4) + wu + wd, u(18)
    room = H - M - st.y - u(34)
    words = k["words"][:max(2, min(4, int((room + gap) // (row + gap))))]  # the record has the most used first

    def layout(w):
        """Base characters stay contiguous; each ruby is centred over its base,
        then pushed right to clear the previous one; returns (bases, rubies, width)."""
        bases, rubies, x, last = [], [], 0, -1e9
        for b, r in w["furigana"]:
            bw = text_w(d, b, fw)
            bases.append((x, b))
            if r:
                rw = text_w(d, r, ff)
                rx = max(x + (bw - rw) / 2, last + u(3), 0)
                rubies.append((rx, r))
                last = rx + rw
            x += bw
        return bases, rubies, max(x, last)
    lay = [layout(w) for w in words]
    gx = x0 + max((l[2] for l in lay), default=0) + u(30)
    wide = xr - gx
    y = H - M - len(words) * row - gap * max(len(words) - 1, 0)
    for w, (bases, rubies, _) in zip(words, lay):
        rbase = y + fu
        wbase = rbase + fd + u(4) + wu
        for rx, r in rubies:
            d.text((x0 + rx, rbase), r, font=ff, fill=MUTED, anchor="ls")
        for bx, b in bases:
            d.text((x0 + bx, wbase), b, font=fw, fill=INK, anchor="ls")
        # a gloss that does not fit loses its last ";" senses, then its brackets, then size
        gloss, gs, lit, ls = w["g"], 22, w.get("lit"), 17
        while text_w(d, gloss, lat(gs)) > wide and ";" in gloss:
            gloss = gloss.rsplit(";", 1)[0]
        if text_w(d, gloss, lat(gs)) > wide:
            gloss = re.sub(r"\s*\([^)]*\)", "", gloss)
        while text_w(d, gloss, lat(gs)) > wide and gs > 14:
            gs -= 1
        cap = -lat(gs).getbbox("H", anchor="ls")[1]
        draw_text(d, gx, wbase - wu + cap, gloss, lat(gs), MUTED)
        if lit:
            while text_w(d, lit, lat(ls)) > wide and ls > 12:
                ls -= 1
            draw_text(d, gx, wbase, lit, lat(ls), LIGHT)
        y += row + gap

    # quantize to the panel's shades
    step = 255 / (LEVELS - 1)
    return im.point(lambda v: round(round(v / step) * step))


def record(api, ch):
    """A kanji's record: from the API on the web, or from a folder that holds it."""
    if api.startswith(("http://", "https://")):
        with urllib.request.urlopen(f"{api.rstrip('/')}/kanji/{urllib.parse.quote(ch)}.json") as r:
            return json.load(r)
    return json.loads((Path(api) / "kanji" / f"{ch}.json").read_text(encoding="utf-8"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("kanji", nargs="+")
    ap.add_argument("--api", default="https://p.migdal.pl/kanly/api", help="the API: its address, or a folder with it (public/api)")
    ap.add_argument("--out", default="cards")
    a = ap.parse_args()

    fetch_fonts()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    for ch in "".join(a.kanji):
        render(record(a.api, ch)).save(out / f"{ch}.png", optimize=True)
        print(out / f"{ch}.png")


if __name__ == "__main__":
    main()
