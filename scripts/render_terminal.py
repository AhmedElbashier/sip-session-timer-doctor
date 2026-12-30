"""Render real ANSI CLI output into a 1200xH terminal-style PNG.
usage: python3 scripts/render_terminal.py out.ansi docs/terminal-output.png
The .ansi file contains lines starting with "$ " for each command, followed by its real stdout."""
import re, sys
from PIL import Image, ImageDraw, ImageFont

src, dst = sys.argv[1], sys.argv[2]
S = 2
W = 1200 * S
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
size = 12 * S
font, bold = ImageFont.truetype(FONT, size), ImageFont.truetype(BOLD, size)
COLORS = {'31': (255, 107, 107), '33': (240, 200, 80), '36': (100, 200, 230), '32': (120, 220, 120), '2': (140, 148, 160)}
FG, BG = (222, 225, 230), (22, 25, 33)

def segments(line):
    color, b = FG, False
    for part in re.split(r'(\x1b\[[0-9;]*m)', line):
        m = re.fullmatch(r'\x1b\[([0-9;]*)m', part)
        if m:
            codes = m.group(1).split(';')
            if codes in (['0'], ['']): color, b = FG, False
            for c in codes:
                if c == '1': b = True
                if c in COLORS: color = COLORS[c]
        elif part:
            yield part, color, b

rows = []
for raw in open(src, encoding='utf8').read().rstrip('\n').split('\n'):
    if raw.startswith('$ '):
        rows.append([(raw, (150, 220, 160), True)])
    else:
        rows.append(list(segments(raw)))

cw = font.getlength('M'); bar = 30 * S; pad = 14 * S
lh = 17 * S
H = int(bar + 2 * pad + lh * len(rows))
img = Image.new('RGB', (W, H), BG); d = ImageDraw.Draw(img)
d.rectangle([0, 0, W, bar], fill=(38, 42, 54))
for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
    d.ellipse([14 * S + i * 20 * S, 9 * S, 26 * S + i * 20 * S, 21 * S], fill=c)
title = 'sip-session-timer-doctor'
tw = font.getlength(title)
d.text(((W - tw) / 2, 8 * S), title, font=font, fill=(170, 176, 186))
y = bar + pad
for segs in rows:
    col = 0
    for s, c, b in segs:
        for ch in s:
            if ch != ' ':
                d.text((pad + cw * col, y), ch, font=bold if b else font, fill=c)
            col += 1
    y += lh
img = img.resize((1200, H // S), Image.LANCZOS)
img.save(dst, optimize=True)
print(dst, img.size, 'rows', len(rows), 'max cols', max(len(''.join(s for s, _, _ in r)) for r in rows))
