"""Turn the raw docs screenshots (docs_shots.py) into the images in
docs/images/decent-profiles.

usage: python3 annotate_docs.py RAW_DIR RUN_LOG DOCS_IMAGES_DIR [OLD_DIR]

RAW_DIR   the shots docs_shots.py wrote (3.png, 5.png, 6.png, ...)
RUN_LOG   its output, with the "RECT name [x,y,w,h]" lines (CSS px)
OLD_DIR   optional: the previous raw shots and outputs for 3 and 6
          (3.png, out-3.png, 6.png, out-6.png). Their red boxes and labels
          are carried over pixel for pixel – the boxes sit around the
          chooser's + button, its first card and Choose, which don't move
          when the charts change. Without OLD_DIR, 3 and 6 are drawn fresh.

Crops (CSS px, screenshots are 2x):
  13 auto-start   panel top - 4   .. note bottom + 96.5 (incl. the timer row)
  14 dial-in card heading top - 10 .. tips bottom + 10
  15 advice       advice top - 402 .. advice bottom + 13.5 (chart + advice)
"""
import json
import re
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

RED = (214, 40, 40)
SCALE = 2

COPY = {
    '5': '5-dflow-editor', '7': '7-before-shot', '8': '8-infusing',
    '9': '9-pouring', '11': '11-machine-settings',
    '11b': '11b-paddle-positions', '12': '12-landscape',
}


def rects(log):
    out = {}
    for name, val in re.findall(r'RECT (\w+) (\[[^\]]*\])', open(log).read()):
        out[name] = json.loads(val)
    return out


def crop(img, top, bottom):
    return img.crop((0, round(top * SCALE), img.width, int(bottom * SCALE)))


def carry(raw_new, raw_old, out_old):
    """Paste the pixels where the old output differs from its raw shot."""
    a = np.asarray(Image.open(raw_old).convert('RGB')).astype(int)
    b = np.asarray(Image.open(out_old).convert('RGB'))
    n = np.asarray(Image.open(raw_new).convert('RGB')).copy()
    mask = np.abs(a - b.astype(int)).max(axis=2) > 8
    n[mask] = b[mask]
    return Image.fromarray(n)


def box(draw, r, pad=4):
    x, y, w, h = [v * SCALE for v in r]
    p = pad * SCALE
    draw.rounded_rectangle((x - p, y - p, x + w + p, y + h + p), radius=8 * SCALE,
                           outline=RED, width=2 * SCALE)


def label(draw, text, x, y):
    try:
        font = ImageFont.truetype('DejaVuSans-Bold.ttf', 11 * SCALE)
    except OSError:
        font = ImageFont.load_default()
    l, t, r, b = draw.textbbox((0, 0), text, font=font)
    pad = 3 * SCALE
    draw.rectangle((x, y, x + r - l + 2 * pad, y + b - t + 2 * pad), fill=RED)
    draw.text((x + pad - l, y + pad - t), text, fill='white', font=font)


def fresh(raw, boxes):
    img = Image.open(raw).convert('RGB')
    d = ImageDraw.Draw(img)
    for r, text, below in boxes:
        box(d, r)
        x = r[0] * SCALE
        y = (r[1] + r[3] + 6) * SCALE if below else (r[1] - 24) * SCALE
        label(d, text, x, y)
    return img


def main():
    raw, log, docs = sys.argv[1:4]
    old = sys.argv[4] if len(sys.argv) > 4 else None
    R = rects(log)
    for k, v in COPY.items():
        Image.open(f'{raw}/{k}.png').save(f'{docs}/{v}.png')
    if old:
        carry(f'{raw}/3.png', f'{old}/3.png', f'{old}/out-3.png').save(f'{docs}/3-add-profile.png')
        carry(f'{raw}/6.png', f'{old}/6.png', f'{old}/out-6.png').save(f'{docs}/6-choose-profile.png')
    else:
        fresh(f'{raw}/3.png', [(R['chooseradd'], '3. To add a profile: tap +', True)]).save(
            f'{docs}/3-add-profile.png')
        fresh(f'{raw}/6.png', [(R['radio'], '5. Select a profile', True),
                               (R['choose'], 'then Choose', False)]).save(f'{docs}/6-choose-profile.png')
    im = Image.open(f'{raw}/13.png')
    crop(im, R['panel'][1] - 4, R['note'][1] + R['note'][3] + 96.5).save(f'{docs}/13-auto-start.png')
    im = Image.open(f'{raw}/14.png')
    crop(im, R['head'][1] - 10, R['tips'][1] + R['tips'][3] + 10).save(f'{docs}/14-dialin-card.png')
    im = Image.open(f'{raw}/15.png')
    a = R['advice']
    crop(im, a[1] - 402, a[1] + a[3] + 13.5).save(f'{docs}/15-dialin-advice.png')


if __name__ == '__main__':
    main()
