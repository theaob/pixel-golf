"""Draw the 512x512 Play Games achievement and leaderboard icons.

Run from the repo root:  python3 scripts/play-games/icons.py OUT_DIR

Each icon is a 32x32 pixel-art badge scaled 16x: a coloured disc, a glyph for
the award and, for counted awards, the goal in a small pixel font. Play Games
crops icons to a circle and greys them out while locked, so everything sits
inside the disc.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

N, S = 32, 16
INK = (26, 20, 38)
WHITE = (255, 255, 255)
GOLD = (255, 209, 102)
GOLD2 = (224, 168, 58)

GLYPHS = {
    'cup': [  # flag in the hole
        '....RRRR....',
        '....RRRRRR..',
        '....RRRR....',
        '....W.......',
        '....W.......',
        '....W.......',
        '....W.......',
        '..KKWKKKK...',
        '.KKKKKKKKK..',
        '..KKKKKKK...',
    ],
    'ball': [
        '...WWWW...',
        '..WWWWWW..',
        '.WWBWWBWW.',
        '.WWWWWWWW.',
        '.WBWWBWWW.',
        '.WWWWWWBW.',
        '..WWBWWW..',
        '...WWWW...',
    ],
    'star': [
        '.....Y.....',
        '....YYY....',
        '....YYY....',
        'YYYYYYYYYYY',
        '.YYYYYYYYY.',
        '..YYYYYYY..',
        '..YYYYYYY..',
        '.YYYY.YYYY.',
        '.YYY...YYY.',
        'YY.......YY',
    ],
    'bird': [
        '..........',
        '.....WW...',
        '....WWKW..',
        'W...WWWWOO',
        'WW..WWWW..',
        'WWWWWWWW..',
        '.WWWWWWW..',
        '..WWWWW...',
        '....O.O...',
    ],
    'down': [
        '...WWWW...',
        '...WWWW...',
        '...WWWW...',
        '...WWWW...',
        'WWWWWWWWWW',
        '.WWWWWWWW.',
        '..WWWWWW..',
        '...WWWW...',
        '....WW....',
    ],
    'flag': [
        'WRRRRRR.',
        'WRRRRRRR',
        'WRRRRRR.',
        'W.......',
        'W.......',
        'W.......',
        'W.......',
        'W.......',
    ],
    'crown': [
        'Y...Y...Y',
        'YY.YYY.YY',
        'YYYYYYYYY',
        'YYYYYYYYY',
        'YRYYYYYRY',
        'YYYYYYYYY',
    ],
    'flame': [
        '....R....',
        '...RR....',
        '...RRR.R.',
        '..RRRRRR.',
        '.RRROORRR',
        '.RROOOORR',
        'RROOYYOORR',
        'RROYYYYORR',
        '.RROYYORR.',
        '..RRRRRR..',
    ],
    'calendar': [
        '.W....W.',
        'RRRRRRRR',
        'RRRRRRRR',
        'WWWWWWWW',
        'WKWWKWWW',
        'WWWWWWWW',
        'WWKWWWKW',
        'WWWWWWWW',
    ],
    'bumper': [
        '...PPPP...',
        '..PPPPPP..',
        '.PPWWWWPP.',
        'PPWPPPPWPP',
        'PPWPPPPWPP',
        'PPWPPPPWPP',
        'PPWPPPPWPP',
        '.PPWWWWPP.',
        '..PPPPPP..',
        '...PPPP...',
    ],
    'spinner': [
        'WW......WW',
        'WWW....WWW',
        '.WWW..WWW.',
        '..WWWWWW..',
        '...WKKW...',
        '...WKKW...',
        '..WWWWWW..',
        '.WWW..WWW.',
        'WWW....WWW',
        'WW......WW',
    ],
    'drop': [
        '....C....',
        '....C....',
        '...CCC...',
        '..CCCCC..',
        '.CCWCCCC.',
        '.CWCCCCC.',
        '.CCCCCCC.',
        '..CCCCC..',
        '...CCC...',
    ],
    'portal': [
        '...PPPP...',
        '.PPCCCCPP.',
        '.PC....CP.',
        'PC..PP..CP',
        'PC.P..P.CP',
        'PC.P..P.CP',
        'PC..PP..CP',
        '.PC....CP.',
        '.PPCCCCPP.',
        '...PPPP...',
    ],
    'trophy': [
        'YYYYYYYYYY',
        'Y.YYYYYY.Y',
        'Y.YYYYYY.Y',
        '.YYYYYYYY.',
        '..YYYYYY..',
        '...YYYY...',
        '....YY....',
        '....YY....',
        '..OOOOOO..',
        '..OOOOOO..',
    ],
}
PAL = {
    'W': WHITE, 'K': INK, 'R': (255, 79, 94), 'O': (255, 159, 28), 'Y': GOLD,
    'B': (160, 168, 210), 'C': (94, 200, 255), 'P': (143, 91, 255),
}

# 3x5 digits for goal badges.
DIGITS = {
    '0': ['WWW', 'W.W', 'W.W', 'W.W', 'WWW'], '1': ['.W.', 'WW.', '.W.', '.W.', 'WWW'],
    '2': ['WW.', '..W', '.W.', 'W..', 'WWW'], '3': ['WW.', '..W', '.W.', '..W', 'WW.'],
    '5': ['WWW', 'W..', 'WW.', '..W', 'WW.'], '7': ['WWW', '..W', '.W.', '.W.', '.W.'],
}

# award or leaderboard id -> (glyph, disc colour, badge text)
ICONS = {
    'first-sink': ('cup', (108, 194, 74), ''),
    'ace': ('ball', (66, 138, 100), '1'),
    'birdies-25': ('bird', (94, 160, 230), '25'),
    'under-par-round': ('down', (60, 170, 130), ''),
    'holes-100': ('flag', (93, 178, 64), '100'),
    'aces-10': ('ball', (200, 80, 200), '10'),
    'stars-50': ('star', (70, 80, 150), '50'),
    'stars-all': ('crown', (110, 60, 160), ''),
    'streak-7': ('flame', (120, 50, 60), '7'),
    'streak-30': ('flame', (60, 30, 50), '30'),
    'dailies-10': ('calendar', (240, 140, 180), '10'),
    'bumpers-100': ('bumper', (60, 70, 100), '100'),
    'spinners-25': ('spinner', (230, 120, 60), '25'),
    'splash-20': ('drop', (40, 90, 160), '20'),
    'portals-25': ('portal', (30, 30, 70), '25'),
    'all-courses': ('trophy', (43, 106, 79), ''),
    'lb-stars': ('star', (43, 106, 79), ''),
    'lb-streak': ('flame', (43, 106, 79), ''),
    'lb-cup': ('trophy', (22, 128, 138), '3'),
}


def shade(c, f):
    return tuple(max(0, min(255, int(v * f))) for v in c)


def draw(glyph, color, badge):
    img = Image.new('RGB', (N, N), INK)
    px = img.load()
    c = (N - 1) / 2
    for y in range(N):
        for x in range(N):
            d = ((x - c) ** 2 + (y - c) ** 2) ** 0.5
            if d <= 14.6:
                px[x, y] = shade(color, 1.18) if (y < 12 and d < 13.4) else color
            elif d <= 15.9:
                px[x, y] = shade(color, 0.6)
    rows = GLYPHS[glyph]
    scale = 2 if max(len(rows), len(rows[0])) <= 12 else 1
    if glyph == 'cup':
        scale = 2
    gh, gw = len(rows) * scale, len(rows[0]) * scale
    oy = (N - gh) // 2 - (3 if badge else 0)
    ox = (N - gw) // 2
    for j, row in enumerate(rows):
        for i, ch in enumerate(row):
            if ch == '.':
                continue
            for dy in range(scale):
                for dx in range(scale):
                    X, Y = ox + i * scale + dx, oy + j * scale + dy
                    if 0 <= X < N and 0 <= Y < N:
                        px[X, Y] = PAL[ch]
    if badge:
        w = len(badge) * 4 - 1 + 2
        bx, by = (N - w) // 2, 23
        for y in range(by - 1, by + 6):
            for x in range(bx - 1, bx + w + 1):
                px[x, y] = INK
        for k, ch in enumerate(badge):
            for j, row in enumerate(DIGITS[ch]):
                for i, v in enumerate(row):
                    if v == 'W':
                        px[bx + 1 + k * 4 + i, by + j] = GOLD
    return img.resize((N * S, N * S), Image.NEAREST)


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for key, (glyph, color, badge) in ICONS.items():
        draw(glyph, color, badge).save(out / f'{key}.png', optimize=True)
    print(f'{len(ICONS)} icons -> {out}')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'scripts/play-games/out')
