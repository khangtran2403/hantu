# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow"]
# ///
"""Kanji cards for an e-paper frame (Inkplate 5 V2, 1280x720, 8 greys): public/inkplate/<n>.png,
n in order of frequency, and weights.bin, from which the frame draws one (see the frame's firmware).

uv run scripts/inkplate.py [--n 2136] [--temperature 1.5]
"""
import argparse
import functools
import json
import re
import struct
import urllib.request
from multiprocessing import Pool
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 1280, 720
S = W / 960  # layout is written in 960-wide design units


def u(v):
    return round(v * S)
INK, MUTED, FAINT, PAPER = 0, 110, 200, 255
LEVELS = 8  # Inkplate 3-bit mode: 8 shades


RAW = Path(__file__).resolve().parent.parent / "data/raw/fonts"
FONTS = {  # free fonts, so CI renders what a Mac does
    "NotoSansJP.ttf": "https://github.com/google/fonts/raw/main/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf",
    "NunitoSans.ttf": "https://github.com/google/fonts/raw/main/ofl/nunitosans/NunitoSans%5BYTLC,opsz,wdth,wght%5D.ttf",
}


def fetch_fonts():
    RAW.mkdir(parents=True, exist_ok=True)
    for name, url in FONTS.items():
        if not (RAW / name).exists():
            urllib.request.urlretrieve(url, RAW / name)


@functools.cache
def font(name, px, style):
    f = ImageFont.truetype(str(RAW / name), px)
    f.set_variation_by_name(style)
    return f


def jp(size, px=False):
    return font("NotoSansJP.ttf", size if px else u(size), "Regular")


def lat(size, bold=False, px=False):
    return font("NunitoSans.ttf", size if px else u(size), "SemiBold" if bold else "Regular")


def text_w(d, s, f):
    return d.textlength(s, font=f)


def is_cjk(c):
    return ord(c) >= 0x2E80


# A line is a list of (text, font, fill) runs drawn on one baseline.
# Its box is measured from the ink of the fonts it uses, not from line gaps.
def extent(f):
    """(up, down): ink above and below the baseline for this font's script."""
    x0, y0, x1, y1 = f.getbbox("漢あHgy", anchor="ls")
    return -y0, y1


def line_box(runs):
    ups, downs = zip(*(extent(f) for _, f, _ in runs)) if runs else ((0,), (0,))
    return max(ups), max(downs)


def draw_line(d, x, base, runs):
    for t, f, fill in runs:
        d.text((x, base), t, font=f, fill=fill, anchor="ls")
        x += text_w(d, t, f)
    return x


def split_script(s, size, fill):
    """Latin in Avenir, CJK in Hiragino."""
    runs, cur, cjk = [], "", None
    for c in s:
        if cur and is_cjk(c) != cjk and not c.isspace():
            runs.append((cur, jp(size) if cjk else lat(size), fill))
            cur = ""
        cur += c
        if not c.isspace():
            cjk = is_cjk(c)
    if cur:
        runs.append((cur, jp(size) if cjk else lat(size), fill))
    return runs


def runs_w(d, runs):
    return sum(text_w(d, t, f) for t, f, _ in runs)


def wrap(d, s, size, maxw):
    """Lines of s that fit maxw, measured with both scripts' fonts."""
    lines, cur = [], ""
    for word in s.split():
        t = (cur + " " + word).strip()
        if not cur or runs_w(d, split_script(t, size, 0)) <= maxw:
            cur = t
        else:
            lines.append(cur)
            cur = word
    return lines + [cur] if cur else lines


def part_name(p, kanji, comps):
    if p in kanji:
        return kanji[p]["keyword"].split(";")[0]
    return comps.get(p, {}).get("meaning", "")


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


def render(ch, k, rank, kanji, comps):
    im = Image.new("L", (W, H), PAPER)
    d = ImageDraw.Draw(im)
    M = u(30)                   # outer margin
    x0, xr = u(440), W - M         # right column

    # left box: the kanji, with its parts centred under it
    lw = x0 - u(30) - M
    cx = M + lw / 2
    # parts on one line, or split over two when they do not fit
    lines = []
    if k.get("sum"):
        def join(parts, sz):
            out = []
            for i, part in enumerate(parts):
                out += ([("  +  ", lat(sz), MUTED)] if i else [])
                out += [(part, jp(sz * 34 // 22), INK), (" " + part_name(part, kanji, comps), lat(sz), MUTED)]
            return out
        parts, h = k["sum"], (len(k["sum"]) + 1) // 2
        for sz in (22, 20, 18, 16, 14):
            lines = [join(parts, sz)]
            if runs_w(d, lines[0]) <= lw:
                break
            lines = [join(parts[:h], sz) + [("  +", lat(sz), MUTED)], join(parts[h:], sz)]
            if len(parts) > 1 and max(runs_w(d, l) for l in lines) <= lw:
                break
        y = H - M
        for line in reversed(lines):
            up, down = line_box(line)
            draw_line(d, cx - runs_w(d, line) / 2, y - down, line)
            y -= up + down + u(10)
    kbottom = H - M - u(70) * len(lines)
    big = jp((360, 330, 290)[len(lines)])
    bb = d.textbbox((0, 0), ch, font=big)
    cy = (M + kbottom) / 2
    d.text((cx - (bb[0] + bb[2]) / 2, cy - (bb[1] + bb[3]) / 2), ch, font=big, fill=INK)

    st = Stack(d, x0, M)

    # header box: keyword left, rank and grade right on the same baseline
    meta = f"#{rank}" + (f"  grade {k['grade']}" if k.get("grade") else "")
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
    # (most used first; those that do not fit the line are left out)
    runs = []
    for r in sorted(k["readings"], key=lambda r: -r["share"]):
        if r["share"] < 0.02:
            continue
        stem, _, oku = r["r"].partition(".")
        one = [(stem, jp(30), INK)] + ([(oku, jp(30), MUTED)] if oku else [])
        one.append((f" {round(100 * r['share'])}%", lat(18), MUTED))
        if runs and sum(text_w(d, t, f) for t, f, _ in runs + one) > xr - x0:
            break
        runs += one + [(" " * 5, lat(18), MUTED)]
    st.line(runs, gap_before=u(22))

    # words box, anchored to the bottom: furigana line + word line per row
    fw, ff, fg = jp(42), jp(19), lat(22)
    fu, fd = extent(ff)
    wu, wd = extent(fw)
    row, gap = fu + fd + u(4) + wu + wd, u(18)
    story_h = u(22) + u(28) * min(2, len(wrap(d, k["story"], 20, xr - x0))) if k.get("story") else 0
    room = H - M - (st.y + story_h + u(30))
    n = max(2, min(4, int((room + gap) // (row + gap))))
    words = sorted(k["words"], key=lambda w: -w["f"])[:n]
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
    top = H - M - len(words) * row - (len(words) - 1) * gap
    y = top
    for w, (bases, rubies, _) in zip(words, lay):
        rbase, wbase = y + fu, y + fu + fd + u(4) + wu
        for rx, r in rubies:
            d.text((x0 + rx, rbase), r, font=ff, fill=MUTED, anchor="ls")
        for bx, b in bases:
            d.text((x0 + bx, wbase), b, font=fw, fill=INK, anchor="ls")
        # a gloss that does not fit loses its last ";" senses, then brackets, then size
        gloss, gf = w["g"], fg
        while text_w(d, gloss, gf) > xr - gx and ";" in gloss:
            gloss = gloss.rsplit(";", 1)[0]
        if text_w(d, gloss, gf) > xr - gx:
            gloss = re.sub(r"\s*\([^)]*\)", "", gloss)
        while text_w(d, gloss, gf) > xr - gx and gf.size > u(14):
            gf = lat(gf.size - 1, px=True)
        d.text((gx, wbase), gloss, font=gf, fill=MUTED, anchor="ls")
        y += row + gap

    # story box: between readings and words, only the lines that fit
    if k.get("story"):
        fs = lat(20)
        lines = wrap(d, k["story"], 20, xr - x0)
        sy = st.y + u(22)
        lh = u(28)
        room = int((top - u(24) - sy) // lh)
        for line in lines[:max(room, 0)]:
            draw_line(d, x0, sy + extent(fs)[0], split_script(line, 20, MUTED))
            sy += lh

    # quantize to the panel's shades
    step = 255 / (LEVELS - 1)
    return im.point(lambda v: round(round(v / step) * step))


def job(args):
    i, ch, out = args
    render(ch, KANJI[ch], i + 1, KANJI, COMPS).save(out / f"{i}.png", optimize=True)


def init(data):
    global KANJI, COMPS
    d = json.load(open(data))
    KANJI, COMPS = d["kanji"], d["components"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=None, help="only the n most frequent")
    ap.add_argument("--data", default="src/data/kanji.json")
    ap.add_argument("--out", default="public/inkplate")
    ap.add_argument("--temperature", type=float, default=1.5, help="p ∝ freq^(1/T)")
    a = ap.parse_args()

    fetch_fonts()
    init(a.data)
    top = sorted(KANJI, key=lambda c: -KANJI[c]["freq"])[: a.n]
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    with Pool(initializer=init, initargs=(a.data,)) as pool:
        pool.map(job, [(i, ch, out) for i, ch in enumerate(top)], chunksize=16)
    json.dump([{"k": c, "f": KANJI[c]["freq"]} for c in top], open(out / "index.json", "w"), ensure_ascii=False)
    # weights.bin: uint32 n, then n float32 running totals of freq^(1/T), little-endian
    acc, cum = 0.0, []
    for c in top:
        acc += KANJI[c]["freq"] ** (1 / a.temperature)
        cum.append(acc)
    (out / "weights.bin").write_bytes(struct.pack(f"<I{len(cum)}f", len(cum), *cum))
    print(f"{len(top)} cards in {out}/")


if __name__ == "__main__":
    main()
