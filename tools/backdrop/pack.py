# Pack a painted horizon (4:1 full circle, 16384 x 4096) into the game under a name:
#   python tools/backdrop/pack.py tools/backdrop/originals/cinder.png cinder 0.1328 0.52
# arguments: picture, horizon name (listed in `skies` in source/src/sim/track.js), sun position across (0..1), horizon line down (0..1)
# optional: where the bottom fade starts (0.93), then the length of that fade; with a length the picture is cut below the fade
# Run from the project root, then build (source/build.mjs).
# Closes the ring, fades the top and bottom edges to their mean colours,
# writes source/assets/sky_<name>.webp (3840 across), sky_<name>x.webp (7680), sky_<name>a.webp and b.webp (halves, 8192 each)
# and sets the name's line in PANO in source/src/scene.js: left edge azimuth (sun at 205 degrees), height and mist colours.
import numpy as np, os, sys, re
from PIL import Image
from scipy.ndimage import gaussian_filter1d
Image.MAX_IMAGE_PIXELS = None
src, name, sunx, hor = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]); fb = float(sys.argv[5]) if len(sys.argv) > 5 else 0.93; fs = float(sys.argv[6]) if len(sys.argv) > 6 else 0
if not re.fullmatch(r'[a-z][a-z0-9]*', name): sys.exit('the name: small letters and digits, a letter first')
a = np.asarray(Image.open(src).convert('RGB')).astype(np.float32); H, W = a.shape[:2]
d = gaussian_filter1d(a[:, :24].mean(1) - a[:, -24:].mean(1), 40, axis=0); n = 1800; k = (1 - np.arange(n) / n) ** 2 * .5
a[:, :n] -= d[:, None, :] * k[None, :, None]; a[:, -n:] += d[:, None, :] * k[::-1][None, :, None]
y = np.arange(H) / H; top = a[:H // 100].mean((0, 1)); bot = a[-H // 100:].mean((0, 1))
kt = np.clip(1 - y / 0.06, 0, 1)[:, None, None]; kb = np.clip((y - fb) / (fs or 1 - fb), 0, 1)[:, None, None]
a = a * (1 - kt) + top * kt; a = a * (1 - kb) + bot * kb; a = np.clip(a, 0, 255).astype(np.uint8)
lin = lambda c: [round(float(v), 3) for v in np.where(c / 255 <= 0.04045, c / 255 / 12.92, ((c / 255 + 0.055) / 1.055) ** 2.4)]
hz = lin(a[int(H * (hor + .03)):int(H * (hor + .06))].reshape(-1, 3).mean(0)); bt = lin(bot); print('mist', hz, 'deep', bt)
rows = min(H, int(np.ceil(H * (fb + fs) / 64)) * 64) if fs else H; cut = rows / H; a = a[:rows]
im = Image.fromarray(a); A = 'source/assets/sky_%s' % name
im.resize((3840, round(960 * cut)), Image.LANCZOS).save(A + '.webp', quality=86, method=6); im.resize((7680, round(1920 * cut)), Image.LANCZOS).save(A + 'x.webp', quality=84, method=6)
Image.fromarray(a[:, :W // 2]).save(A + 'a.webp', quality=84, method=4); Image.fromarray(a[:, W // 2:]).save(A + 'b.webp', quality=84, method=4)
print([(e, os.path.getsize(A + e + '.webp')) for e in ('', 'x', 'a', 'b')])
p = 'source/src/scene.js'; s = open(p, encoding='utf-8', newline='').read()
new = "%s: [%s, %s, %s, %s, %s, 28, 2.2, %s, %s, %s, 0.0013, %s]" % (name, round(0.5694 - sunx, 4), round(0.7854 * cut, 4), hz[0], hz[1], hz[2], round(bt[0] * .7, 3), round(bt[1] * .7, 3), round(bt[2] * .7, 3), round(hor / cut, 4))
s2, c = re.subn(r"(const PANO = \{[^}]*?)\b%s: \[[^\]]*\]" % name, lambda m: m.group(1) + new, s)
if not c: s2, c = re.subn(r"(const PANO = \{[^}]*?\])( \})", lambda m: m.group(1) + ', ' + new + m.group(2), s)
if not c: sys.exit('PANO not found in scene.js: add "%s" there by hand' % new)
open(p, 'w', encoding='utf-8', newline='').write(s2); print('PANO:', new)
