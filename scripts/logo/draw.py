"""Draws the title logo ("The AoB's Pixel Golf") pixel by pixel.

    python3 -I scripts/logo/draw.py

Needs numpy and Pillow. Writes src/logo.png (the game and the Play feature
graphic) and site/logo.png (the landing page), one image pixel per logo pixel.
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
W, H = 124, 86
YY, XX = np.mgrid[0:H, 0:W]
INK = '1a1426'  # --ink in src/style.css

SMALL = {
    'T': ['11111', '11111', '.11..', '.11..', '.11..', '.11..', '.11..'],
    'h': ['11...', '11...', '1111.', '11.11', '11.11', '11.11', '11.11'],
    'e': ['.....', '.....', '.111.', '11.11', '11111', '11...', '.1111'],
    'A': ['.111.', '11.11', '11.11', '11111', '11.11', '11.11', '11.11'],
    'o': ['.....', '.....', '.111.', '11.11', '11.11', '11.11', '.111.'],
    'B': ['1111.', '11.11', '11.11', '1111.', '11.11', '11.11', '1111.'],
    "'": ['11', '11', '1.', '..', '..', '..', '..'],
    's': ['....', '....', '.111', '11..', '.11.', '..11', '111.'],
    ' ': ['..'] * 7,
}


def small_text(text):
    rows = ['.'.join(SMALL[c][i] for c in text) for i in range(7)]
    return np.array([[q == '1' for q in r] for r in rows])


def letter(c, w, h=22, s=8, t=6, k=3):
    """Slanted letter mask: w wide before the slant, s stem, t bar, k corner cut."""
    a = np.zeros((h, w), bool)

    def box(x, y, bw, bh, v=True):
        a[y:y + bh, x:x + bw] = v

    def cut(right, bottom, y0=0, y1=h):
        for i in range(k):
            y = y1 - 1 - i if bottom else y0 + i
            if right:
                a[y, w - (k - i):] = False
            else:
                a[y, :k - i] = False

    if c == 'X':  # drawn already slanted, so both strokes step evenly
        out = np.zeros((h, w + (h - 1) // 3), bool)
        for y in range(h):
            out[y, 7 + y // 4:7 + y // 4 + s] = True
            out[y, h - 1 - y:h - 1 - y + s] = True
        return out
    if c == 'P':
        box(0, 0, w, 15), box(0, 0, s, h), box(s, 5, w - 2 * s, 5, False)
        cut(True, False), cut(True, True, y1=15)
    elif c == 'I':
        box(0, 0, w, h)
    elif c == 'E':
        box(0, 0, s, h), box(0, 0, w, t), box(0, h - t, w, t), box(0, (h - t) // 2, w - 2, t)
    elif c == 'L':
        box(0, 0, s, h), box(0, h - t, w, t)
    elif c == 'F':
        box(0, 0, s, h), box(0, 0, w, t), box(0, (h - t) // 2, w - 2, t)
    elif c in 'GO':
        box(0, 0, w, h), box(s, t, w - 2 * s, h - 2 * t, False)
        if c == 'G':
            m = (h - t) // 2
            box(w - s, t, s, m - t, False), box(w // 2, m, w - w // 2, t)
        for right in (False, True):
            for bottom in (False, True):
                cut(right, bottom)
    out = np.zeros((h, w + (h - 1) // 3), bool)
    for y in range(h):
        o = (h - 1 - y) // 3
        out[y, o:o + w] = a[y]
    return out


def shift(a, dx, dy):
    b = np.zeros_like(a)
    b[dy:, dx:] = a[:H - dy, :W - dx]
    return b


def grow(a):
    p = np.pad(a, 1)
    return np.logical_or.reduce([p[1 + y:H + 1 + y, 1 + x:W + 1 + x] for y in (-1, 0, 1) for x in (-1, 0, 1)])


def disc(cx, cy, r):
    return (XX - cx) ** 2 + (YY - cy) ** 2 <= r * r


def fill_small_gaps(a, limit=30):
    """Fill enclosed specks of background between letters with ink."""
    seen = a.copy()
    out = a.copy()
    for y0, x0 in zip(*np.nonzero(~a)):
        if seen[y0, x0]:
            continue
        seen[y0, x0] = True
        todo, region = [(y0, x0)], []
        while todo:
            y, x = todo.pop()
            region.append((y, x))
            for v, u in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= v < H and 0 <= u < W and not seen[v, u]:
                    seen[v, u] = True
                    todo.append((v, u))
        if len(region) < limit:
            for y, x in region:
                out[y, x] = True
    return out


px = np.zeros((H, W, 4), np.uint8)


def paint(mask, color):
    px[mask] = tuple(int(color[i:i + 2], 16) for i in (0, 2, 4)) + (255,)


def rect(x, y, w, h, color):
    paint((XX >= x) & (XX < x + w) & (YY >= y) & (YY < y + h), color)


def place(a, x, y):
    b = np.zeros((H, W), bool)
    b[y:y + a.shape[0], x:x + a.shape[1]] = a
    return b


def word(text, widths, x, y, face, side_color):
    m = np.zeros((H, W), bool)
    for c, w in zip(text, widths):
        m |= place(letter(c, w), x, y)
        x += w + 4
    side = shift(m, 0, 1) | shift(m, 0, 2) | shift(m, 0, 3)
    paint(grow(m | side), INK)
    paint(side, side_color)
    paint(m, face)


word('PIXEL', [19, 8, 22, 17, 17], 9, 13, 'fff6df', '2f6fd0')
word('GOLF', [21, 21, 17, 17], 15, 42, 'ffd166', 'd8542f')
paint(place(small_text("The AoB's"), 18, 3), 'ffffff')

# Fairway strip with the ball rolling toward the cup.
for i in range(7):
    rect(9 - i // 2, 71 + i, 107, 1, '74cf4b' if i < 5 else '2f8a3c')
rect(9, 70, 107, 1, INK)
for x in range(15, 71, 7):
    rect(x, 73, 4, 1, 'd9f7b0')
ball = disc(80.5, 71.5, 3.4)
paint(grow(ball), INK)
paint(ball, 'ffffff')
paint(ball & ~disc(79.5, 70.5, 3.4), 'c3c9e2')

# Cup, flagstick and flag.
rect(102, 72, 9, 3, INK)
rect(105, 45, 3, 28, INK)
rect(106, 45, 1, 29, 'ffffff')
flag = np.zeros((H, W), bool)
for i, w in enumerate([4, 7, 9, 9, 9, 7, 4]):
    flag[45 + i, 107:107 + w] = True
paint(grow(flag) & ~flag & (XX > 106), INK)
paint(flag, 'ff4f5e')
paint(flag & (YY > 48), 'd43448')

# Ink outline around everything, then a soft drop shadow.
art = px[..., 3] > 0
outline = grow(art)
outline = fill_small_gaps(outline | shift(outline, 0, 1))
out = np.zeros_like(px)
out[shift(outline, 1, 2)] = (26, 20, 38, 90)
out[outline] = (26, 20, 38, 255)
out[art] = px[art]
image = Image.fromarray(out)
image = image.crop(image.getbbox())
for target in ('src/logo.png', 'site/logo.png'):
    image.save(ROOT / target, optimize=True)
print('logo', image.size)
