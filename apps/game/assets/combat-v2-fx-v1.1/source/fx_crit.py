"""Crit flash FX: 120 ms impact flash (4 frames x 30 ms) + 2 spark sprites, transparent PNGs.

Style anchor: ART-1 attribute icons v1.1 (offence family = mustard, ink outline, white core,
cream light). Outline: 5 rig px at 1x (= 2 pt at the fight-view bot scale 250/640, the same
weight as the icons' 2 pt ink outline). Drawn at 4x and downsampled for 1x and 2x.
"""
from __future__ import annotations
import json, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
from common import ROOT, PAL

INK, WHITE, CREAM = PAL['ink'], PAL['white'], PAL['cream']
MUST, PRESS = PAL['mustard'], PAL['pressed']
STEEL, STEEL_LO, STEEL_HI = PAL['steel'], PAL['steel_lo'], PAL['steel_hi']
SS = 4                 # supersample over 2x
S1 = 256               # 1x canvas (rig px)
OUT_1X = 5             # ink outline, rig px at 1x
FRAME_MS = 30
N = 4
OUT = ROOT / 'fx' / 'crit'
OUT2 = ROOT / 'fx@2x' / 'crit'


def rgba(h, a=255):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def star(cx, cy, r_out, r_in, n=8, rot=0.0, jitter=()):
    pts = []
    for i in range(2 * n):
        r = r_out if i % 2 == 0 else r_in
        if jitter and i % 2 == 0:
            r *= jitter[(i // 2) % len(jitter)]
        a = math.radians(rot) + math.pi * i / n
        pts.append((cx + r * math.sin(a), cy - r * math.cos(a)))
    return pts


def layer(size):
    return Image.new('RGBA', (size, size), (0, 0, 0, 0))


def outlined(size, shapes, width):
    """shapes: [(kind, geom, fill_hex)] drawn in order on one fill layer; the union gets an ink
    outline of `width` px (dilation), like the icons."""
    fill = layer(size)
    d = ImageDraw.Draw(fill)
    for kind, g, col in shapes:
        if kind == 'poly':
            d.polygon(g, fill=rgba(col))
        elif kind == 'ellipse':
            d.ellipse(g, fill=rgba(col))
        elif kind == 'ring':
            box, w = g
            d.ellipse(box, outline=rgba(col), width=int(w))
    import numpy as np
    from scipy.ndimage import distance_transform_edt
    m = np.array(fill.getchannel('A')) > 0
    dist = distance_transform_edt(~m)
    dil = np.clip((width + 0.5 - dist) * 255, 0, 255).astype(np.uint8)
    ink = Image.new('RGBA', (size, size), rgba(INK))
    ink.putalpha(Image.fromarray(dil, 'L'))
    ink.alpha_composite(fill)
    return ink


def spark_a(size, scale):
    """Mustard shard with a white core (offence family)."""
    L, Wd = 46 * scale, 15 * scale
    c = size / 2
    body = [(c - L / 2, c), (c - L * 0.05, c - Wd / 2), (c + L / 2, c), (c - L * 0.05, c + Wd / 2)]
    core = [(c - L * 0.18, c), (c + L * 0.02, c - Wd * 0.2), (c + L * 0.32, c), (c + L * 0.02, c + Wd * 0.2)]
    return outlined(size, [('poly', body, MUST), ('poly', core, WHITE)], OUT_1X * scale)


def spark_b(size, scale):
    """Hex nut knocked off the frame (steel, scrapyard read)."""
    c = size / 2
    r = 13 * scale
    hexp = [(c + r * math.cos(math.radians(60 * i + 30)), c + r * math.sin(math.radians(60 * i + 30))) for i in range(6)]
    hi = [(c + r * 0.98 * math.cos(math.radians(60 * i + 30)), c + r * 0.98 * math.sin(math.radians(60 * i + 30))) for i in (3, 4, 5)] + [(c, c)]
    hole = (c - r * 0.42, c - r * 0.42, c + r * 0.42, c + r * 0.42)
    im = outlined(size, [('poly', hexp, STEEL), ('poly', hi, STEEL_HI)], OUT_1X * scale)
    ImageDraw.Draw(im).ellipse(hole, fill=rgba(INK))
    return im


# frame recipes in 1x rig px around the canvas centre (contact point)
FRAMES = [
    # white-hot pop, peak burst, burst breaking inside the shock ring, ring + shards fading
    dict(r_out=60, r_in=36, rot=0, core=30, ring=None, alpha=255, shards=0, inner=WHITE),
    dict(r_out=100, r_in=58, rot=9, core=36, ring=None, alpha=255, shards=0, inner=CREAM),
    dict(r_out=66, r_in=44, rot=18, core=0, ring=(84, 9), alpha=255, shards=6, inner=CREAM),
    dict(r_out=0, r_in=0, rot=26, core=0, ring=(98, 5), alpha=150, shards=6, inner=CREAM),
]
JIT = (1.0, 0.84, 0.95, 0.78, 1.0, 0.88, 0.8, 0.97, 0.76, 0.9)
# spark tracks: (dx, dy, rot_deg, scale) per frame, 1x px from the contact point; A flies up-back,
# B (the nut) pops up-forward and tumbles
TRACK_A = [(-14, -10, -28, 0.8), (-46, -40, -32, 1.0), (-78, -66, -36, 1.0), (-102, -84, -40, 0.9)]
TRACK_B = [(10, -6, 0, 0.8), (40, -34, 35, 1.0), (66, -50, 80, 1.0), (86, -54, 125, 0.95)]


def burst_frame(spec, size, scale):
    c = size / 2
    shapes = []
    if spec['r_out']:
        shapes.append(('poly', star(c, c, spec['r_out'] * scale, spec['r_in'] * scale, 10, spec['rot'], JIT), MUST))
        shapes.append(('poly', star(c, c, spec['r_out'] * 0.66 * scale, spec['r_in'] * 0.72 * scale, 10, spec['rot'] + 7, JIT[::-1]), spec['inner']))
        if spec['core']:
            shapes.append(('ellipse', (c - spec['core'] * scale, c - spec['core'] * scale, c + spec['core'] * scale, c + spec['core'] * scale), WHITE))
    im = outlined(size, shapes, OUT_1X * scale) if shapes else layer(size)
    if spec['ring']:
        r, w = spec['ring']
        ring = outlined(size, [('ring', ((c - r * scale, c - r * scale, c + r * scale, c + r * scale), w * scale), MUST)], max(2, OUT_1X * 0.6) * scale)
        im = Image.alpha_composite(ring, im)
    if spec['shards']:
        sh = []
        for k in range(spec['shards']):
            a = math.radians(spec['rot'] + k * 360 / spec['shards'])
            r0 = (62 if spec['alpha'] == 255 else 82) * scale
            L, Wd = 26 * scale, 9 * scale
            ux, uy = math.sin(a), -math.cos(a)
            px, py = -uy, ux
            x0, y0 = c + ux * r0, c + uy * r0
            sh.append(('poly', [(x0 - ux * L / 2, y0 - uy * L / 2), (x0 + px * Wd / 2, y0 + py * Wd / 2),
                                (x0 + ux * L / 2, y0 + uy * L / 2), (x0 - px * Wd / 2, y0 - py * Wd / 2)], MUST if k % 2 else CREAM))
        im = Image.alpha_composite(im, outlined(size, sh, OUT_1X * scale))
    if spec['alpha'] < 255:
        a = im.getchannel('A').point(lambda v: v * spec['alpha'] // 255)
        im.putalpha(a)
    return im


def place(dst, spr, dx, dy, rot, sc, scale, alpha=255):
    s = spr.rotate(-rot, resample=Image.Resampling.BICUBIC, expand=True)
    if sc != 1:
        s = s.resize((max(1, int(s.width * sc)), max(1, int(s.height * sc))), Image.Resampling.LANCZOS)
    if alpha < 255:
        s.putalpha(s.getchannel('A').point(lambda v: v * alpha // 255))
    c = dst.width / 2
    dst.alpha_composite(s, (int(round(c + dx * scale - s.width / 2)), int(round(c + dy * scale - s.height / 2))))


def down(im, size):
    return im.resize((size, size), Image.Resampling.LANCZOS)


def build():
    for d in (OUT, OUT2, OUT / 'layers', OUT2 / 'layers'):
        d.mkdir(parents=True, exist_ok=True)
    big = S1 * 2 * SS
    sc = 2 * SS
    spa_big = spark_a(64 * sc, sc)
    spb_big = spark_b(48 * sc, sc)
    # sprites alone (1x tiles 64x64 / 48x48)
    for nm, im, s in (('spark-a', spa_big, 64), ('spark-b', spb_big, 48)):
        down(im, s).save(OUT / 'layers' / f'crit-{nm}.png')
        down(im, s * 2).save(OUT2 / 'layers' / f'crit-{nm}.png')
    files = []
    for i, spec in enumerate(FRAMES):
        flash = burst_frame(spec, big, sc)
        down(flash, S1).save(OUT / 'layers' / f'crit-flash-{i:02d}.png')
        down(flash, S1 * 2).save(OUT2 / 'layers' / f'crit-flash-{i:02d}.png')
        comp = flash.copy()
        al = spec['alpha']
        for spr, tr in ((spa_big, TRACK_A), (spb_big, TRACK_B)):
            dx, dy, rot, s = tr[i]
            place(comp, spr, dx, dy, rot, s, sc, alpha=255 if i < 3 else 200)
        down(comp, S1).save(OUT / f'crit-{i:02d}.png')
        down(comp, S1 * 2).save(OUT2 / f'crit-{i:02d}.png')
        files.append(f'fx/crit/crit-{i:02d}.png')
    meta = {
        'id': 'crit_flash', 'frames': files, 'frames@2x': [f.replace('fx/', 'fx@2x/') for f in files],
        'frame_ms': FRAME_MS, 'duration_ms': FRAME_MS * N, 'frame_count': N,
        'size_1x': [S1, S1], 'pivot_1x': [S1 // 2, S1 // 2], 'pivot_note': 'centre = contact point (renderer-provided, same as hit-spark)',
        'units': 'rig px at 1x (same space as the bot rig); 2x files are the same art at double resolution',
        'z': 'above hitFx (ENVIRONMENT_LAYER_Z.hitFx = 80) or replace hit-spark on a crit',
        'mirror': 'mirror with the attacker facing; art is symmetric except the spark tracks',
        'peak_frame': 1, 'reduced_motion_frame': 1,
        'layers': {
            'flash': [f'fx/crit/layers/crit-flash-{i:02d}.png' for i in range(N)],
            'spark_a': {'png': 'fx/crit/layers/crit-spark-a.png', 'size_1x': [64, 64], 'what': 'mustard shard, white core',
                        'track': [{'frame': i, 'offset_1x': [t[0], t[1]], 'rot_deg': t[2], 'scale': t[3]} for i, t in enumerate(TRACK_A)]},
            'spark_b': {'png': 'fx/crit/layers/crit-spark-b.png', 'size_1x': [48, 48], 'what': 'steel hex nut knocked off',
                        'track': [{'frame': i, 'offset_1x': [t[0], t[1]], 'rot_deg': t[2], 'scale': t[3]} for i, t in enumerate(TRACK_B)]},
        },
        'outline_px_1x': OUT_1X,
        'palette': {'ink': INK, 'white': WHITE, 'cream': CREAM, 'mustard': MUST, 'pressed': PRESS, 'steel': STEEL, 'steel_hi': STEEL_HI},
    }
    (ROOT / 'fx' / 'crit' / 'crit.json').write_text(json.dumps(meta, indent=1) + '\n')
    print('crit fx written')


if __name__ == '__main__':
    build()
