"""Generate every app icon asset from one pixel-art design: "On the lip"
(a golf ball teetering on the edge of the cup, flag beside it).

Run from the repo root:  python3 scripts/android-icons.py

Outputs
  android/.../mipmap-*/ic_launcher_background.png   adaptive icon background (sky + grass)
  android/.../mipmap-*/ic_launcher_foreground.png   adaptive icon foreground (cup, flag, ball)
  android/.../mipmap-*/ic_launcher_monochrome.png   Android 13+ themed-icon silhouette
  android/.../mipmap-*/ic_launcher(.png|_round.png) legacy icons (Android 7)
  android/.../drawable*/splash.png                  splash screens
  android/.../drawable-*/ic_stat_pixelgolf.png      notification icon
  store/play-icon-512.png                           Google Play listing icon
  public/icon.svg, public/icon-192.png, public/icon-512.png   web favicon / PWA

The art is drawn on a pixel grid in "art units" around the centre (0, 0).
Adaptive icons use a 54-unit grid (108dp / 2), so every Android density is an
exact integer scale (2, 3, 4, 6, 8 px per unit) and stays crisp. Everything
important sits inside Android's 66dp safe circle (radius 16.5 units).
"""
from pathlib import Path
from PIL import Image, ImageDraw

RES = Path('android/app/src/main/res')
INK = (26, 20, 38, 255)
C = {
    'sky1': (43, 106, 79), 'sky2': (54, 122, 90), 'sky3': (66, 138, 100),
    'g1': (108, 194, 74), 'g2': (93, 178, 64), 'g3': (168, 230, 122), 'gdark': (66, 140, 56),
    'flag': (255, 79, 94), 'flag2': (212, 52, 72), 'pole': (244, 244, 244), 'pole2': (190, 196, 214),
    'ball': (255, 255, 255), 'ball2': (214, 220, 255), 'ball3': (160, 168, 210),
    'cup': (26, 20, 38), 'cream': (255, 246, 224),
}


def rgba(c):
    return c + (255,) if len(c) == 3 else c


HORIZON = 4  # art-unit y of the top of the grass (positive = down)


def background(G):
    """Sky bands above the horizon, grass below; fills a GxG grid."""
    im = Image.new('RGBA', (G, G))
    d = ImageDraw.Draw(im)
    o = G // 2
    for y in range(G):
        ay = y - o
        if ay < HORIZON:
            col = C['sky1'] if ay < -9 else C['sky2'] if ay < -1 else C['sky3']
        elif ay < HORIZON + 1:
            col = C['g3']
        else:
            col = C['g1'] if (ay - HORIZON) % 6 < 5 else C['g2']
        d.line([(0, y), (G, y)], fill=rgba(col))
    # dithered band edges in the sky
    for edge, above in ((-9, 'sky1'), (-1, 'sky2')):
        y = o + edge
        for x in range(0, G, 2):
            d.point((x + (y % 2), y), rgba(C[above]))
    return im


def ball(d, cx, cy, r):
    """Cel-shaded ball, lit from the top-left, with a few dimples."""
    for y in range(int(cy - r - 1), int(cy + r + 2)):
        for x in range(int(cx - r - 1), int(cx + r + 2)):
            dx, dy = x - cx + 0.5, y - cy + 0.5
            if dx * dx + dy * dy <= r * r:
                lit = (-dx - dy) / (r * 1.4)
                col = C['ball'] if lit > -0.2 else C['ball2'] if lit > -0.75 else C['ball3']
                d.point((x, y), rgba(col))
    for ox, oy in [(-1, -3), (2, -2), (-3, 0), (1, 1), (3, 2), (-1, 3), (-4, -2), (4, -1), (0, -1), (-2, 2)]:
        x, y = cx + ox * r / 5, cy + oy * r / 5
        if (x - cx) ** 2 + (y - cy) ** 2 < (r - 1.3) ** 2:
            d.point((int(x), int(y)), rgba(C['ball2'] if -ox - oy > -1 else C['ball3']))
    d.point((int(cx - r * 0.45), int(cy - r * 0.5)), rgba(C['ball']))
    d.point((int(cx - r * 0.45) + 1, int(cy - r * 0.5)), rgba(C['ball']))


def outline(fg):
    """1px dark outline around opaque pixels, like the game's silhouette lines."""
    out = fg.copy()
    px, po = fg.load(), out.load()
    w, h = fg.size
    for y in range(h):
        for x in range(w):
            if px[x, y][3] == 0 and any(
                0 <= x + dx < w and 0 <= y + dy < h and px[x + dx, y + dy][3] > 0
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
            ):
                po[x, y] = INK
    return out


def foreground(G, ox=0):
    """Cup, flag and ball on a transparent GxG grid (centred, shifted ox units)."""
    o = G // 2
    P = lambda x, y: (o + ox + x, o + y)
    fg = Image.new('RGBA', (G, G), (0, 0, 0, 0))
    d = ImageDraw.Draw(fg)
    # Cup: dark hole with a darker grass rim, on the grass just below the horizon.
    d.ellipse([*P(-14, 5), *P(5, 12)], fill=rgba(C['gdark']))
    d.ellipse([*P(-13, 6), *P(4, 11)], fill=rgba(C['cup']))
    # Inner far wall of the hole catches a little light.
    d.arc([*P(-13, 6), *P(4, 11)], 200, 340, fill=(60, 50, 80, 255))
    # Flag pole standing in the cup, flag waving to the right.
    d.line([P(-8, -14), P(-8, 9)], fill=rgba(C['pole']))
    d.point(P(-8, 8), rgba(C['pole2']))
    d.polygon([P(-7, -14), P(2, -12), P(-7, -9)], fill=rgba(C['flag']))
    d.line([P(-7, -10), P(-1, -12)], fill=rgba(C['flag2']))
    # Ball resting on the right-hand lip, hanging over the hole.
    ball(d, o + ox + 6, o + 2.5, 7)
    fg = outline(fg)
    # Soft shadow on the grass (drawn after the outline so it has none).
    sh = Image.new('RGBA', (G, G), (0, 0, 0, 0))
    ds = ImageDraw.Draw(sh)
    ds.ellipse([*P(8, 9), *P(15, 11)], fill=(30, 80, 30, 110))
    sh.alpha_composite(fg)
    fg = sh
    # "Wobble" ticks: will it drop?
    d = ImageDraw.Draw(fg)
    for x0, y0 in ((14, -5), (15, -1)):
        d.line([P(x0, y0), P(x0 + 1, y0)], fill=rgba(C['cream']))
    return fg


def full(G, ox=0):
    im = background(G)
    im.alpha_composite(foreground(G, ox))
    return im


def silhouette(G):
    """White ball + flag silhouette (themed icons, notifications)."""
    o = G // 2
    P = lambda x, y: (o + x, o + y)
    im = Image.new('RGBA', (G, G), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    white = (255, 255, 255, 255)
    d.line([P(-8, -14), P(-8, 9)], fill=white, width=2)
    d.polygon([P(-7, -14), P(2, -12), P(-7, -9)], fill=white)
    d.ellipse([*P(-1, -5), *P(13, 9)], fill=white)
    d.ellipse([*P(-14, 9), *P(-1, 12)], fill=white)
    return im


def scale(im, size):
    return im.resize((size, size), Image.NEAREST)


def save(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)
    print(path, img.size)


def masked_circle(img):
    s = img.size[0]
    mask = Image.new('L', (s, s), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, s - 1, s - 1], fill=255)
    out = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


# ---- Android adaptive icons (54-unit grid -> 2/3/4/6/8 px per unit)
ADAPTIVE = {'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432}
LEGACY = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}
bg54, fg54 = background(54), foreground(54)
mono54 = silhouette(54)
legacy = full(40)  # crop of the scene for pre-Android-8 square icons
for dens, px in ADAPTIVE.items():
    d = RES / f'mipmap-{dens}'
    save(scale(bg54, px), d / 'ic_launcher_background.png')
    save(scale(fg54, px), d / 'ic_launcher_foreground.png')
    save(scale(mono54, px), d / 'ic_launcher_monochrome.png')
    lp = LEGACY[dens]
    save(scale(legacy, lp), d / 'ic_launcher.png')
    save(masked_circle(scale(legacy, lp)), d / 'ic_launcher_round.png')

for name in ('ic_launcher.xml', 'ic_launcher_round.xml'):
    (RES / 'mipmap-anydpi-v26' / name).write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@mipmap/ic_launcher_background"/>\n'
        '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
        '    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>\n'
        '</adaptive-icon>\n'
    )

# ---- Splash screens: the scene centred on the sky colour.
for p in sorted(RES.glob('drawable*/splash.png')):
    w, h = Image.open(p).size
    k = max(1, int(min(w, h) * 0.6) // 40)
    art = scale(full(40), 40 * k)
    mask = Image.new('L', art.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, art.size[0] - 1, art.size[1] - 1], radius=art.size[0] // 5, fill=255)
    img = Image.new('RGBA', (w, h), rgba(C['sky1']))
    img.paste(art, ((w - art.size[0]) // 2, (h - art.size[1]) // 2), mask)
    save(img, p)

# ---- Notification icon (white silhouette; Android tints it).
for dens, size in {'mdpi': 24, 'hdpi': 36, 'xhdpi': 48, 'xxhdpi': 72, 'xxxhdpi': 96}.items():
    sil = silhouette(54).crop((11, 11, 43, 43))  # 32-unit square around the art
    # Not an integer scale at every density, so smooth it (it's a tinted silhouette).
    save(sil.resize((size, size), Image.LANCZOS), RES / f'drawable-{dens}' / 'ic_stat_pixelgolf.png')

# ---- Play Store listing icon: 512x512, full bleed (Play applies its own mask).
save(scale(full(32, ox=-1), 512).convert('RGBA'), Path('store/play-icon-512.png'))  # opaque RGBA: Play asks for a 32-bit PNG. 16 px per unit, art fills the frame

# ---- Web: favicon SVG (one rect per run of same-coloured pixels) + PWA PNGs.
web = full(40)
px = web.load()
rects = []
for y in range(40):
    x = 0
    while x < 40:
        c = px[x, y]
        x2 = x
        while x2 + 1 < 40 and px[x2 + 1, y] == c:
            x2 += 1
        rects.append(f'<rect x="{x}" y="{y}" width="{x2 - x + 1}" height="1" fill="#{c[0]:02x}{c[1]:02x}{c[2]:02x}"/>')
        x = x2 + 1
Path('public/icon.svg').write_text(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" shape-rendering="crispEdges">'
    + ''.join(rects) + '</svg>\n'
)
print('public/icon.svg', len(rects), 'rects')
save(scale(full(48), 192), Path('public/icon-192.png'))
save(scale(full(32, ox=-1), 512), Path('public/icon-512.png'))
