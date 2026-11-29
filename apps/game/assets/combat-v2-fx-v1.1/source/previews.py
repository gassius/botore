"""ART-2 previews: phone GIFs on the Repair Yard arena, build-matrix GIFs, key-frame contact sheets,
reduced-motion stills. Reads the sealed kit / shapes / weapons / environment packs; writes only here."""
from __future__ import annotations
import json, math, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from common import ROOT, ENV, WEAPONS, kit, base_clips, FPS

F = lambda s, b=False: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans' + ('-Bold' if b else '') + '.ttf', int(s))
CREAM, PAPER, GRAPH, STEEL = '#F4E4C8', '#E2CFAD', '#302D27', '#938A7C'
GY_RIG = 495
PV = ROOT / 'previews'
K = kit()
BASE = base_clips()
C = json.loads((ROOT / 'animation' / 'clips-combat-v2.json').read_text())['clips']
CRIT = json.loads((ROOT / 'fx' / 'crit' / 'crit.json').read_text())
CRIT_IM = [Image.open(ROOT / p).convert('RGBA') for p in CRIT['frames@2x']]
_BG = {}


def arena(W, H, dim=0.22):
    key = (W, H, dim)
    if key not in _BG:
        bg = Image.new('RGBA', (720, 1120), GRAPH)
        for f in ['repair-yard-wall.png', 'repair-yard-floor.png', 'repair-yard-floor-markings.png']:
            bg.alpha_composite(Image.open(ENV / 'background' / f).convert('RGBA'))
        s = W / 720
        bg = bg.resize((W, int(1120 * s)), Image.Resampling.LANCZOS)
        out = Image.new('RGBA', (W, H), GRAPH)
        out.alpha_composite(bg, (0, H - bg.height))
        if dim:
            out.alpha_composite(Image.new('RGBA', (W, H), (36, 34, 30, int(255 * dim))))
        _BG[key] = out
    return _BG[key].copy()


def shadow(img, cx, cy, w):
    d = ImageDraw.Draw(img, 'RGBA')
    d.ellipse((cx - w / 2, cy - w * .09, cx + w / 2, cy + w * .09), fill=(20, 18, 15, 60))


def blit(img, pose, weapon, scheme, combo, gx, gy, width_px, mirror=False, extra=()):
    K.set_combo(*combo)
    s = width_px / 640
    shadow(img, gx, gy - 2 * s, 330 * s)
    bot = K.assemble_scheme(pose, weapon, scheme, out_scale=s, res=2, size=img.size,
                            offset=(gx - 320 * s, gy - GY_RIG * s), mirror=mirror, extra=extra)
    img.alpha_composite(bot)


def rig_to_screen(x, y, gx, gy, width_px, mirror=False):
    s = width_px / 640
    if mirror:
        x = 640 - x
    return gx - 320 * s + x * s, gy - GY_RIG * s + y * s


def crit_at(img, i, cx, cy, width_px, mirror=False):
    s = width_px / 640
    im = CRIT_IM[i]
    sz = int(round(CRIT['size_1x'][0] * s))
    im = im.resize((sz, sz), Image.Resampling.LANCZOS)
    if mirror:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    img.alpha_composite(im, (int(cx - sz / 2), int(cy - sz / 2)))


def crit_point(pose, w, combo):
    """Contact point = the attacker's weapon striking face at the contact frame (engine: renderer-provided)."""
    from ik import pt
    K.set_combo(*combo)
    m = K.matrices(pose, w)
    wa = K.m['weapons'][w]['asset']
    a = K.a[wa]
    x, y = pt(m[wa], (a['width'] * 0.5, a['height'] * 0.12))
    return rig_to_screen(x, y, HERO_X, GROUND, BOT_W)


def gif_durations(n):
    # 30 fps as close as GIF centiseconds allow: 30/40/30 ms pattern = 33.3 ms average
    return [40 if k % 3 == 1 else 30 for k in range(n)]


def attack_track(w, hit=True):
    """Attacker frames; on a miss the baked hit-stop frames are skipped (kit contract)."""
    cl = BASE[w]['attack']
    hs = set((cl.get('events') or {}).get('hit_stop_frames') or [])
    idx = [i for i in range(len(cl['frames'])) if hit or i not in hs]
    c = cl['events']['contact_frame']
    return [cl['frames'][i] for i in idx], idx.index(c), (len(hs) if hit else 0)


def idle_pose(w):
    return BASE[w]['attack']['frames'][0]


# ------------------------------------------------------------------------------------ phone GIFs
SCENES = {
    'block': dict(hero=('hammer', 'cinder', ('welder', 'boiler', 'heavy', 'piston')),
                  opp=('sword', 'petrol', ('visor', 'chassis', 'stock', 'stock')), mode='block'),
    'avoid_dodge': dict(hero=('spear', 'drab', ('can', 'slab', 'stock', 'piston')),
                        opp=('axe', 'oxide', ('welder', 'chassis', 'heavy', 'stock')), mode='miss'),
    'avoid_reflex': dict(hero=('sword', 'oxide', ('visor', 'chassis', 'stock', 'stock')),
                         opp=('dagger', 'ink', ('can', 'chassis', 'stock', 'stock')), mode='miss'),
    'tired_idle': dict(hero=('axe', 'cobalt', ('can', 'boiler', 'heavy', 'stock')),
                       opp=('mace', 'oxide', ('visor', 'slab', 'stock', 'stock')), mode='loop'),
    'shaken': dict(hero=('mace', 'frost', ('welder', 'slab', 'stock', 'piston')),
                   opp=('hammer', 'oxide', ('visor', 'chassis', 'heavy', 'stock')), mode='after_hit'),
    'crit_flash': dict(hero=('hammer', 'oxide', ('welder', 'boiler', 'heavy', 'piston')),
                       opp=('shield', 'petrol', ('can', 'chassis', 'stock', 'stock')), mode='crit'),
}
HERO_X, OPP_X, GROUND, BOT_W = 98, 302, 700, 250


def scene_frames(name):
    sc = SCENES[name]
    hw, hs, hc = sc['hero']
    ow, os_, oc = sc['opp']
    out = []   # list of (hero_pose, hero_w, opp_pose, opp_w, crit_idx, label)
    lead = [(idle_pose(hw), idle_pose(ow), None, 'idle')] * 8
    if sc['mode'] in ('block', 'miss'):
        clip = C[hw][name]
        hit = sc['mode'] == 'block'
        att, ac, hsn = attack_track(ow, hit=hit)
        if name == 'block':
            rc = clip['events']['contact_frame']
        elif name == 'avoid_dodge':
            rc = [k['frame'] for k in clip['keys'] if k['label'] == 'sidestep'][0] - 1
        else:
            rc = [k['frame'] for k in clip['keys'] if k['label'] == 'snap'][0] - 1
        start = ac - rc          # defender starts so its contact/key lands on the attacker contact
        seq = []
        ri = None
        for t in range(len(att)):
            j = t - start
            # engine hit-stop: both bots freeze for the attacker's hit-stop frames (block only)
            if hit and ac < t <= ac + hsn:
                j = ac - start
            if j < 0:
                hp = idle_pose(hw); lab = 'idle'
            elif j < len(clip['frames']):
                if hit and t > ac + hsn:
                    j = t - start - hsn
                hp = clip['frames'][min(j, len(clip['frames']) - 1)]; lab = f'{name} f{min(j, len(clip["frames"]) - 1)}'
            else:
                hp = idle_pose(hw); lab = 'idle'
            if hit and t > ac + hsn:
                jj = t - start - hsn
                hp = clip['frames'][jj] if 0 <= jj < len(clip['frames']) else idle_pose(hw)
                lab = f'{name} f{jj}' if 0 <= jj < len(clip['frames']) else 'idle'
            seq.append((hp, att[t], None, lab))
        out = lead + seq + [(idle_pose(hw), idle_pose(ow), None, 'idle')] * 8
    elif sc['mode'] == 'loop':
        clip = C[hw]['tired_in']['frames'] + C[hw]['tired_idle']['frames'] * 3 + C[hw]['tired_out']['frames']
        out = lead[:4] + [(p, idle_pose(ow), None, 'tired') for p in clip] + lead[:4]
    elif sc['mode'] == 'after_hit':
        att, ac, hsn = attack_track(ow, hit=True)
        hr = BASE[hw]['hit_react']['frames']
        seq = []
        for t in range(len(att)):
            if t <= ac + hsn:
                hp = idle_pose(hw); lab = 'idle'
            else:
                j = t - ac - hsn - 1
                hp = hr[j] if j < len(hr) else idle_pose(hw); lab = 'hit_react'
            seq.append((hp, att[t], None, lab))
        # status_changed shaken -> wobble plays on the next idle beat
        seq += [(p, idle_pose(ow), None, 'shaken') for p in C[hw]['shaken']['frames']]
        seq += [(idle_pose(hw), idle_pose(ow), None, 'idle')] * 4
        seq += [(p, idle_pose(ow), None, 'shaken') for p in C[hw]['shaken']['frames']]
        out = lead + seq + lead[:6]
    elif sc['mode'] == 'crit':
        att, ac, hsn = attack_track(hw, hit=True)
        hr = BASE[ow]['hit_react']['frames']
        seq = []
        for t in range(len(att)):
            ci = t - ac if 0 <= t - ac < 4 else None
            if t <= ac + hsn:
                op = idle_pose(ow)
            else:
                j = t - ac - hsn - 1
                op = hr[j] if j < len(hr) else idle_pose(ow)
            seq.append((att[t], op, ci, 'crit' if ci is not None else ''))
        out = lead + seq + lead
    return out, sc


def phone_gif(name):
    frames, sc = scene_frames(name)
    hw, hs, hc = sc['hero']
    ow, os_, oc = sc['opp']
    W, H = 390, 844
    ims = []
    for hp, op, ci, lab in frames:
        im = arena(W, H)
        blit(im, op, ow, os_, oc, OPP_X, GROUND, BOT_W, mirror=True)
        blit(im, hp, hw, hs, hc, HERO_X, GROUND, BOT_W)
        if ci is not None:
            # contact point: the defender's chest front, renderer-provided in the engine
            cx, cy = crit_point(hp, hw, hc)
            crit_at(im, ci, cx, cy, BOT_W)
        d = ImageDraw.Draw(im)
        d.rectangle((0, 0, W, 54), fill=GRAPH)
        d.text((12, 8), f'BOTORE · ART-2 combat v2 · {name}', font=F(14, True), fill=CREAM)
        sub = {'block': f'{hw} {"+".join(hc)} blocks {ow}', 'avoid_dodge': f'{hw} sidesteps {ow} hard attack',
               'avoid_reflex': f'{hw} reflex-snaps {ow} quick attack', 'tired_idle': f'{hw} tired_in > tired_idle x3 > tired_out',
               'shaken': f'{hw} hit, then shaken wobble x2', 'crit_flash': f'{hw} crit on {ow} (flash 4 x 30 ms)'}[name]
        d.text((12, 30), sub + ' · 30 fps · 390×844', font=F(10), fill=PAPER)
        ims.append(im.convert('RGB').quantize(colors=192, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE))
    path = PV / 'gif' / f'{name}-phone-390x844.gif'
    path.parent.mkdir(parents=True, exist_ok=True)
    ims[0].save(path, save_all=True, append_images=ims[1:], duration=gif_durations(len(ims)), loop=0, optimize=False)
    print('gif', path.name, len(ims))
    return path


# ------------------------------------------------------------------------------------ build matrix GIFs
MATRIX = [
    ('sword', 'oxide', ('visor', 'chassis', 'stock', 'stock'), 'stock · sword'),
    ('hammer', 'cinder', ('welder', 'boiler', 'heavy', 'piston'), 'heaviest · hammer'),
    ('spear', 'drab', ('can', 'slab', 'heavy', 'stock'), 'heavy arms · spear'),
    ('dagger', 'ink', ('can', 'chassis', 'stock', 'piston'), 'dagger'),
    ('shield', 'petrol', ('welder', 'slab', 'stock', 'stock'), 'shield'),
    ('axe', 'cobalt', ('visor', 'boiler', 'heavy', 'stock'), 'axe'),
    ('mace', 'frost', ('can', 'boiler', 'stock', 'piston'), 'mace'),
]


def matrix_gif(name):
    cw, ch = 150, 230
    W, H = cw * len(MATRIX), ch + 30
    clip = {w: C[w][name]['frames'] for w, *_ in MATRIX}
    n = max(len(v) for v in clip.values())
    reps = 2 if name != 'tired_idle' else 1
    hold = 6
    seq = list(range(n)) + [n - 1] * hold
    seq = seq * reps
    ims = []
    bg = arena(W, H + 260, 0.18).crop((0, 260, W, H + 260))
    for f in seq:
        im = bg.copy()
        for k, (w, scheme, combo, lab) in enumerate(MATRIX):
            fr = clip[w]
            p = fr[f % len(fr)] if name == 'tired_idle' else fr[min(f, len(fr) - 1)]
            blit(im, p, w, scheme, combo, k * cw + cw // 2, H - 14, 136)
        d = ImageDraw.Draw(im)
        d.rectangle((0, 0, W, 22), fill=GRAPH)
        d.text((6, 5), f'{name} · all 7 weapons, mixed shapes · f{f if name != "tired_idle" else f % n:02d}/{n} · 30 fps', font=F(10, True), fill=CREAM)
        for k, (*_, lab) in enumerate(MATRIX):
            d.text((k * cw + 6, 26), lab, font=F(9), fill=CREAM)
        ims.append(im.convert('RGB').quantize(colors=192, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE))
    path = PV / 'gif' / f'{name}-all-weapons.gif'
    ims[0].save(path, save_all=True, append_images=ims[1:], duration=gif_durations(len(ims)), loop=0)
    print('gif', path.name, len(ims))


# ------------------------------------------------------------------------------------ contact sheets
SHEET_BUILDS = [
    ('sword', 'oxide', ('visor', 'chassis', 'stock', 'stock'), 'stock sword'),
    ('hammer', 'cinder', ('welder', 'boiler', 'heavy', 'piston'), 'heaviest + hammer'),
    ('spear', 'drab', ('can', 'slab', 'heavy', 'stock'), 'heavy arms + spear (long)'),
    ('shield', 'petrol', ('welder', 'chassis', 'stock', 'piston'), 'shield'),
    ('dagger', 'ink', ('can', 'boiler', 'heavy', 'piston'), 'dagger heavy arms'),
]


def key_idx(name, w):
    cl = C[w][name]
    idx = [k['frame'] for k in cl['keys'] if k['frame'] < len(cl['frames'])]
    if name == 'tired_idle':
        idx = [0, 9, 18, 27]
    if name == 'shaken':
        idx = [0, 2, 3, 5, 6, 8, 11]
    return sorted(set(idx))


def contact_sheet(names, out, cw=210, ch=250):
    rows = [(n, b) for n in names for b in SHEET_BUILDS]
    cols = max(len(key_idx(n, b[0])) for n, b in rows)
    W, H = 170 + cols * cw, 40 + len(rows) * ch
    im = Image.new('RGBA', (W, H), PAPER)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 34), fill=GRAPH)
    d.text((10, 8), 'BOTORE · ART-2 combat v2 · key frames (30 fps) · Repair Yard floor line', font=F(16, True), fill=CREAM)
    floor = arena(cw, ch + 400, 0.1).crop((0, 400, cw, ch + 400))
    for r, (n, (w, scheme, combo, lab)) in enumerate(rows):
        y = 40 + r * ch
        d.text((8, y + 10), n, font=F(13, True), fill=GRAPH)
        d.text((8, y + 30), lab, font=F(10), fill=GRAPH)
        d.text((8, y + 46), '+'.join(combo), font=F(9), fill=GRAPH)
        d.text((8, y + 62), f'{len(C[w][n]["frames"])} f · {len(C[w][n]["frames"]) * 1000 // FPS} ms', font=F(10), fill=GRAPH)
        for c, i in enumerate(key_idx(n, w)):
            cell = floor.copy()
            blit(cell, C[w][n]['frames'][i], w, scheme, combo, cw // 2 - 10, ch - 16, cw * 0.95)
            cd = ImageDraw.Draw(cell)
            cd.rectangle((0, 0, cw, 18), fill=GRAPH)
            cd.text((4, 3), f'f{i} {C[w][n]["meta"][i]["label"]}', font=F(10, True), fill=CREAM)
            im.alpha_composite(cell, (170 + c * cw, y))
    im.convert('RGB').save(out)
    print('sheet', out.name, im.size)


# ------------------------------------------------------------------------------------ reduced motion
RM_FRAME = {}


def rm_frames():
    out = {}
    for w in WEAPONS:
        out[w] = {}
        for name in ('block', 'avoid_dodge', 'avoid_reflex', 'tired_idle', 'shaken'):
            cl = C[w][name]
            want = {'block': 'impact', 'avoid_dodge': 'sidestep', 'avoid_reflex': 'snap', 'tired_idle': 'tired', 'shaken': 'wobble_a'}[name]
            out[w][name] = [k['frame'] for k in cl['keys'] if k['label'] == want][0]
    return out


def reduced_motion():
    fr = rm_frames()
    d1 = ROOT / 'reduced-motion'
    for w in WEAPONS:
        for name, i in fr[w].items():
            K.set_combo('visor', 'chassis', 'stock', 'stock')
            for res, sc, sub in ((1, 0.5, ''), (2, 1.0, '@2x')):
                im = K.assemble_scheme(C[w][name]['frames'][i], w, 'oxide', out_scale=sc, res=2, stage=True)
                p = d1 / f'stills{sub}' / f'rm-{name}-{w}.png'
                p.parent.mkdir(parents=True, exist_ok=True)
                im.save(p)
    # crit still = peak frame
    for sub, src in (('', CRIT['frames'][CRIT['reduced_motion_frame']]), ('@2x', CRIT['frames@2x'][CRIT['reduced_motion_frame']])):
        Image.open(ROOT / src).save(d1 / f'stills{sub}' / 'rm-crit_flash.png')
    (d1 / 'reduced-motion.json').write_text(json.dumps({
        'rule': 'reducedMotion: do not play the clip; show this single frame for the clip duration (or the UX-4 static callout time, 1200 ms), then return to idle. tired_idle: hold the still for as long as Tired is on. crit: show the peak frame once (no flash sequence), with the CRIT! callout.',
        'frame_index': fr, 'crit_flash_frame': CRIT['reduced_motion_frame'],
        'stills': 'reduced-motion/stills/rm-<clip>-<weapon>.png (400x400, stage at 0.5 of 1x rig px, stock shapes, oxide) and stills@2x/ (800x800)'}, indent=1) + '\n')
    # sheet
    names = ['block', 'avoid_dodge', 'avoid_reflex', 'tired_idle', 'shaken']
    cw = 160
    sh = Image.new('RGBA', (cw * (len(names) + 1) + 90, cw * len(WEAPONS) + 30), CREAM)
    d = ImageDraw.Draw(sh)
    d.text((6, 6), 'Reduced-motion stills (one per state; stock shapes, oxide)', font=F(13, True), fill=GRAPH)
    for c, n in enumerate(names + ['crit_flash']):
        d.text((90 + c * cw + 4, 22), n, font=F(10, True), fill=GRAPH)
    for r, w in enumerate(WEAPONS):
        d.text((6, 30 + r * cw + cw // 2), w, font=F(11, True), fill=GRAPH)
        for c, n in enumerate(names):
            im = Image.open(d1 / 'stills' / f'rm-{n}-{w}.png').resize((cw, cw), Image.Resampling.LANCZOS)
            sh.alpha_composite(im, (90 + c * cw, 30 + r * cw))
        if r == 0:
            im = Image.open(d1 / 'stills' / 'rm-crit_flash.png').resize((cw, cw), Image.Resampling.LANCZOS)
            sh.alpha_composite(im, (90 + len(names) * cw, 30))
    sh.convert('RGB').save(PV / 'reduced-motion-stills-sheet.png')
    print('reduced motion stills done')
    return fr


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    PV.mkdir(exist_ok=True)
    names = ['block', 'avoid_dodge', 'avoid_reflex', 'tired_idle', 'shaken']
    if what in ('all', 'sheets'):
        for n in names + ['tired_in', 'tired_out']:
            contact_sheet([n], PV / f'contact-sheet-{n}.png')
        contact_sheet(names, PV / 'contact-sheet-all-builds.png')
    if what in ('all', 'gifs'):
        for n in names + ['crit_flash']:
            phone_gif(n)
    if what in ('all', 'matrix'):
        for n in names:
            matrix_gif(n)
    if what in ('all', 'rm'):
        reduced_motion()


def scene_strip(name, a, b, out, crop=(0, 470, 390, 716), every=1):
    frames, sc = scene_frames(name)
    hw, hs, hc = sc['hero']
    ow, os_, oc = sc['opp']
    cells = []
    for t in range(a, min(b, len(frames)), every):
        hp, op, ci, lab = frames[t]
        im = arena(390, 844)
        blit(im, op, ow, os_, oc, OPP_X, GROUND, BOT_W, mirror=True)
        blit(im, hp, hw, hs, hc, HERO_X, GROUND, BOT_W)
        if ci is not None:
            cx, cy = crit_point(hp, hw, hc)
            crit_at(im, ci, cx, cy, BOT_W)
        im = im.crop(crop)
        ImageDraw.Draw(im).text((4, 4), f't{t} {lab}', font=F(11, True), fill='yellow')
        cells.append(im)
    w, h = cells[0].size
    cols = min(6, len(cells))
    rows = (len(cells) + cols - 1) // cols
    sh = Image.new('RGB', (w * cols, h * rows))
    for k, im in enumerate(cells):
        r, c = divmod(k, cols)
        sh.paste(im.convert('RGB'), (c * w, r * h))
    sh.save(out)
