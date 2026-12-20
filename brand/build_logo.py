#!/usr/bin/env python3
"""PaceUp logo mastırlarını geometriden üretir (bağımlılık yok).

    python3 brand/build_logo.py

Çıktı: brand/svg/*.svg. Tüm şekiller dolu kontur (stroke yok); dolu parçalar
saat yönünün tersine, delikler saat yönünde çizilir, fill-rule nonzero.
Geometriyi değiştirmek için yalnızca aşağıdaki sabitlere dokunun.
"""
import math
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "svg")

ORANGE = "#FF4501"  # tokens.ts → accent
INK = "#0D0D0D"  # tokens.ts → background (koyu)
PAPER = "#F5F5F5"  # tokens.ts → text.primary (koyu tema)


# ---------------------------------------------------------------- kontur aracı
class Contour:
    """Doğru ve daire yaylarından oluşan kapalı kontur; yönü tersine çevrilebilir."""

    def __init__(self, x, y):
        self.start = (x, y)
        self.segs = []  # ("L", x, y) | ("A", cx, cy, r, a0, a1)

    def line(self, x, y):
        self.segs.append(("L", x, y))
        return self

    def arc(self, cx, cy, r, a0, a1):
        # a0 → a1 derece; artan açı ekranda saat yönü (y aşağı)
        self.segs.append(("A", cx, cy, r, a0, a1))
        return self

    def _end(self, s):
        if s[0] == "L":
            return (s[1], s[2])
        _, cx, cy, r, a0, a1 = s
        return pol(cx, cy, r, a1)

    def points(self):
        pts = [self.start]
        for s in self.segs:
            if s[0] == "L":
                pts.append((s[1], s[2]))
            else:
                _, cx, cy, r, a0, a1 = s
                n = max(2, int(abs(a1 - a0) / 3))
                pts += [pol(cx, cy, r, a0 + (a1 - a0) * i / n) for i in range(1, n + 1)]
        return pts

    def area(self):
        p = self.points()
        return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2

    def reversed(self):
        ends = [self.start] + [self._end(s) for s in self.segs]
        c = Contour(*ends[-1])
        for i in range(len(self.segs) - 1, -1, -1):
            s = self.segs[i]
            if s[0] == "L":
                c.line(*ends[i])
            else:
                _, cx, cy, r, a0, a1 = s
                c.arc(cx, cy, r, a1, a0)
        return c

    def oriented(self, solid):
        # ekran koordinatında pozitif alan = saat yönü
        cw = self.area() > 0
        return self.reversed() if cw == solid else self

    def shifted(self, dx, dy):
        c = Contour(self.start[0] + dx, self.start[1] + dy)
        for sg in self.segs:
            c.segs.append(("L", sg[1] + dx, sg[2] + dy) if sg[0] == "L" else ("A", sg[1] + dx, sg[2] + dy, *sg[3:]))
        return c

    def d(self):
        f = lambda v: f"{v:.2f}".rstrip("0").rstrip(".")
        out = [f"M{f(self.start[0])} {f(self.start[1])}"]
        for s in self.segs:
            if s[0] == "L":
                out.append(f"L{f(s[1])} {f(s[2])}")
            else:
                _, cx, cy, r, a0, a1 = s
                x, y = pol(cx, cy, r, a1)
                large = 1 if abs(a1 - a0) > 180 else 0
                sweep = 1 if a1 > a0 else 0
                out.append(f"A{f(r)} {f(r)} 0 {large} {sweep} {f(x)} {f(y)}")
        return "".join(out) + "Z"


def pol(cx, cy, r, a):
    a = math.radians(a)
    return (cx + r * math.cos(a), cy + r * math.sin(a))


def disc(cx, cy, r):
    return Contour(*pol(cx, cy, r, 0)).arc(cx, cy, r, 0, 180).arc(cx, cy, r, 180, 360)


def capsule(x0, y0, x1, y1, w):
    """İki merkez noktası arasında yuvarlak uçlu kalın çubuk."""
    ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
    r = w / 2
    a, b = pol(x0, y0, r, ang - 90), pol(x1, y1, r, ang - 90)
    c = Contour(*a).line(*b).arc(x1, y1, r, ang - 90, ang + 90)
    c.line(*pol(x0, y0, r, ang + 90)).arc(x0, y0, r, ang + 90, ang + 270)
    return c


def band(cx, cy, R, w, a0, a1, cap0="round", cap1="round"):
    """Merkez yarıçapı R, kalınlığı w olan yay şerit; uçlar round ya da butt."""
    ro, ri = R + w / 2, R - w / 2
    c = Contour(*pol(cx, cy, ro, a0)).arc(cx, cy, ro, a0, a1)
    if cap1 == "round":
        px, py = pol(cx, cy, R, a1)
        c.arc(px, py, w / 2, a1, a1 + 180)
    else:
        c.line(*pol(cx, cy, ri, a1))
    c.arc(cx, cy, ri, a1, a0)
    if cap0 == "round":
        px, py = pol(cx, cy, R, a0)
        c.arc(px, py, w / 2, a0 + 180, a0 + 360)
    return c


def rect(x, y, w, h):
    return Contour(x, y).line(x + w, y).line(x + w, y + h).line(x, y + h)


def path(solids, holes=(), fill="#000", transform=None):
    parts = [c.oriented(True).d() for c in solids] + [c.oriented(False).d() for c in holes]
    t = f' transform="{transform}"' if transform else ""
    return f'<path fill="{fill}"{t} d="{"".join(parts)}"/>'


def bbox(contours):
    pts = [p for c in contours for p in c.points()]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


# ---------------------------------------------------------------- tavşan
# Kafa bir daire, iki kulak 38° geriye yatık kapsül, göz negatif alan.
# Kulaklar arasındaki boşluk ≥ 1/24 tuval: 32 px'te kapanmasın diye.
EAR_TILT = 38


def hare(small=False):
    a = math.radians(EAR_TILT)
    ux, uy = -math.sin(a), -math.cos(a)
    if small:  # 16–32 px kesimi: kalın kulak, geniş aralık, büyük göz
        head = (136, 170, 64)
        ears = [((150, 128), 84, 42), ((94, 142), 64, 42)]
        eye = (165, 160, 13)
    else:
        head = (136, 168, 60)
        ears = [((146, 124), 92, 34), ((98, 136), 74, 34)]
        eye = (162, 158, 10)
    solids = [capsule(x, y, x + ux * L, y + uy * L, w) for (x, y), L, w in ears]
    solids.append(disc(*head))
    holes = [disc(*eye)]
    return solids, holes


def centred(solids, holes, size=256, optical=-4):
    """Sembolü tuvale ortalar; optik merkez geometrik merkezin biraz üstünde."""
    x0, y0, x1, y1 = bbox(solids)
    tx = size / 2 - (x0 + x1) / 2
    ty = size / 2 - (y0 + y1) / 2 + optical
    return f"translate({tx:.2f} {ty:.2f})", (x1 - x0, y1 - y0), (tx, ty)


# ---------------------------------------------------------------- kelime markası
# Geometrik, yuvarlak uçlu küçük harf "paceup". x-yüksekliği 100 birim.
W = 29  # çizgi kalınlığı
R = 37  # kase merkez yarıçapı (R + W/2 = 51.5: x-yüksekliğini 1.5 birim taşar)
XT, BL = 70, 170
MID = (XT + BL) / 2
TOP, BOT, DESC = XT + W / 2, BL - W / 2, 214


def stem(x, y0, y1):
    return capsule(x, y0, x, y1, W)


def e_bar(cx):
    """e'nin yatay çubuğu: eğrilerden ince (yataylar optik olarak kalın görünür),
    sağ ucu kasenin dış hattında biter, alt köşesi yumuşatılmış."""
    t, rr = W * 0.62, W * 0.22
    y0, y1 = MID - t / 2, MID + t / 2
    xr = cx + math.sqrt((R + W / 2) ** 2 - (t / 2) ** 2)
    c = Contour(cx - R, y0).line(xr, y0).line(xr, y1 - rr)
    c.arc(xr - rr, y1 - rr, rr, 0, 90)
    return c.line(cx - R, y1)


def wordmark():
    """(solids, holes, genişlik) — harf aralıkları optik olarak elle ayarlı."""
    S, H = [], []
    x = 0
    # p
    s = x + W / 2
    S += [stem(s, TOP, DESC), disc(s + R, MID, R + W / 2)]
    H += [disc(s + R, MID, R - W / 2)]
    x = s + 2 * R + W / 2
    # a  (yuvarlak→yuvarlak: dar)
    cx = x + 10 + R + W / 2
    S += [disc(cx, MID, R + W / 2), stem(cx + R, TOP, BOT)]
    H += [disc(cx, MID, R - W / 2)]
    x = cx + R + W / 2
    # c  (gövde→yuvarlak)
    cx = x + 13 + R + W / 2
    S += [band(cx, MID, R, W, 45, 315)]
    x = cx + R * math.cos(math.radians(45)) + W / 2
    # e  (açık c'nin yanında: en dar)
    cx = x + 6 + R + W / 2
    S += [band(cx, MID, R, W, 58, 360 - math.degrees(math.asin(W * 0.31 / (R + W / 2))), cap1="butt"), e_bar(cx)]
    x = cx + R + W / 2
    # u  (yuvarlak→gövde)
    ls = x + 13 + W / 2
    rs = ls + 2 * R
    S += [stem(ls, TOP, MID), stem(rs, TOP, BOT), band((ls + rs) / 2, MID, R, W, 0, 180, "butt", "butt")]
    x = rs + W / 2
    # p  (gövde→gövde: en geniş)
    s = x + 18 + W / 2
    S += [stem(s, TOP, DESC), disc(s + R, MID, R + W / 2)]
    H += [disc(s + R, MID, R - W / 2)]
    x = s + 2 * R + W / 2
    return S, H, x


# ---------------------------------------------------------------- dosyalar
def svg(vb, body, title="PaceUp"):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"><title>{title}</title>{body}</svg>\n'


def write(name, content):
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        f.write(content)


def main():
    hs, hh = hare()
    t, (hw, hhgt), (htx, hty) = centred(hs, hh)
    for name, col in [("black", "#000"), ("white", "#FFF"), ("orange", ORANGE)]:
        write(f"symbol-{name}.svg", svg("0 0 256 256", path(hs, hh, col, t)))
    ss, sh = hare(small=True)
    ts, _, (stx, sty) = centred(ss, sh)
    write("symbol-small-black.svg", svg("0 0 256 256", path(ss, sh, "#000", ts)))
    write("symbol-small-orange.svg", svg("0 0 256 256", path(ss, sh, ORANGE, ts)))

    ws, wh, ww = wordmark()
    wx0, wy0, wx1, wy1 = bbox(ws)
    for name, col in [("black", "#000"), ("white", "#FFF"), ("orange", ORANGE)]:
        write(f"wordmark-{name}.svg", svg(f"{wx0 - 8:.0f} {wy0 - 8:.0f} {wx1 - wx0 + 16:.0f} {wy1 - wy0 + 16:.0f}", path(ws, wh, col)))

    # Yatay yerleşim: sembol yüksekliği = 2 × x-yüksekliği; kelimenin x-yüksekliği
    # kafanın ortasına hizalı. Aralık = kafa yarıçapı.
    sx0, sy0, sx1, sy1 = bbox(hs)
    k = 0.62  # kelime ölçeği
    head_cy, head_r = 168, 60
    gap = head_r * 0.9
    wtx = sx1 + gap - wx0 * k
    wty = head_cy - MID * k + 6
    def horiz(sym_col, word_col):
        body = path(hs, hh, sym_col) + path(ws, wh, word_col, f"translate({wtx:.2f} {wty:.2f}) scale({k})")
        x1 = wtx + wx1 * k
        y0, y1 = sy0, max(sy1, wty + wy1 * k)
        pad = 24
        return svg(f"{sx0 - pad:.0f} {y0 - pad:.0f} {x1 - sx0 + 2 * pad:.0f} {y1 - y0 + 2 * pad:.0f}", body)
    for name, sc, wc in [("black", "#000", "#000"), ("white", "#FFF", "#FFF"), ("color-on-light", ORANGE, INK), ("color-on-dark", ORANGE, PAPER)]:
        write(f"horizontal-{name}.svg", horiz(sc, wc))

    # Dikey yerleşim: sembol üstte, kelime ortalı altta.
    k2 = 0.7
    scx = (sx0 + sx1) / 2
    vtx = scx - (wx0 + wx1) / 2 * k2
    vty = sy1 + 44 - wy0 * k2
    def stacked(sym_col, word_col):
        body = path(hs, hh, sym_col) + path(ws, wh, word_col, f"translate({vtx:.2f} {vty:.2f}) scale({k2})")
        x0, x1 = min(sx0, vtx + wx0 * k2), max(sx1, vtx + wx1 * k2)
        y1 = vty + wy1 * k2
        pad = 24
        return svg(f"{x0 - pad:.0f} {sy0 - pad:.0f} {x1 - x0 + 2 * pad:.0f} {y1 - sy0 + 2 * pad:.0f}", body)
    for name, sc, wc in [("black", "#000", "#000"), ("white", "#FFF", "#FFF"), ("color-on-light", ORANGE, INK), ("color-on-dark", ORANGE, PAPER)]:
        write(f"stacked-{name}.svg", stacked(sc, wc))

    # Uygulama ikonu: turuncu zemin, beyaz tavşan (kenar yuvarlatmayı iOS yapar).
    # Sembol ikonun ~%62'si: iOS ızgarasının iç dairesine oturur.
    icon_scale = 0.62
    def icon(bg, fg, small=False):
        s_, h_ = (ss, sh) if small else (hs, hh)
        x0, y0, x1, y1 = bbox(s_)
        sc = 256 * icon_scale / max(x1 - x0, y1 - y0)
        tx = 128 - (x0 + x1) / 2 * sc
        ty = 128 - (y0 + y1) / 2 * sc - 4
        return svg("0 0 256 256", f'<rect width="256" height="256" fill="{bg}"/>' + path(s_, h_, fg, f"translate({tx:.2f} {ty:.2f}) scale({sc:.4f})"))
    write("app-icon.svg", icon(ORANGE, "#FFF"))
    write("app-icon-dark.svg", icon(INK, ORANGE))
    write("app-icon-small.svg", icon(ORANGE, "#FFF", small=True))

    # Spinner'ın kullandığı path (ortalanmış, 256'lık tuval) → mobile
    def baked(sol, hol, dx, dy):
        return "".join([c.shifted(dx, dy).oriented(True).d() for c in sol] + [c.shifted(dx, dy).oriented(False).d() for c in hol])
    hy0, hy1 = bbox(hs)[1] + hty, bbox(hs)[3] + hty
    ts_path = os.path.join(os.path.dirname(OUT), "..", "mobile", "src", "components", "ui", "hareMark.ts")
    with open(os.path.normpath(ts_path), "w", encoding="utf-8") as f:
        f.write(
            "// brand/build_logo.py üretir — elle düzenlemeyin.\n"
            "// PaceUp tavşanı, 256×256 tuvalde ortalanmış; fill-rule nonzero.\n"
            "export const HARE_VIEWBOX = 256;\n"
            f'export const HARE_PATH =\n  "{baked(hs, hh, htx, hty)}";\n'
            "// Küçük boy kesimi (≤ 24 pt): kalın kulak, geniş aralık, büyük göz.\n"
            f'export const HARE_PATH_SMALL =\n  "{baked(ss, sh, stx, sty)}";\n'
            f"// Kafanın alt kenarı (zıplama gölgesi buraya oturur).\n"
            f"export const HARE_BASELINE = {hy1:.1f};\n"
            f"export const HARE_HEAD_CX = {136 + htx:.1f};\n"
        )
    print(f"sembol bbox {hw:.0f}×{hhgt:.0f}, kelime {wx1 - wx0:.0f}×{wy1 - wy0:.0f} → {OUT}")


if __name__ == "__main__":
    main()
