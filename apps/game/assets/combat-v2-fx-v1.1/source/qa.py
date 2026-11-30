"""Raster QA of every ART-2 clip frame on every weapon x shape combo (7 x 36 = 252 builds).

Per frame (1x, 640 rig canvas):
  face_weapon_px   opaque weapon/shield px inside the head's face rect (must be 0)
  eye_visible      share of yellow visor-eye px not covered by anything drawn over the head (>= 0.80)
  guard_clip_px    opaque weapon px overlapping upper/fore-arm tiles of either arm (hands and a
                   GRIP_ZONE disk around every gripping hand excluded; a shield may cover its own arm),
                   compared with the same build's idle frame: excess must stay <= GUARD_CLIP_EXCESS
  lowest_body      lowest opaque body row; grounded frames: |lowest - 494| <= 3; all frames <= 496
  lowest_weapon    lowest opaque weapon row (<= 496: no weapon through the floor)
Writes validation/qa-report.json.
"""
from __future__ import annotations
import json, sys, time, hashlib
from multiprocessing import Pool
import numpy as np
from PIL import Image
from common import ROOT, WEAPONS, COMBOS, kit

GY = 495
GUARD_CLIP_EXCESS = 900   # px at 1x; idle-relative
# documented exception: the shield block braces the near (right) fist and forearm on the shield rim;
# the near arm is drawn over the shield by kit z-order (arm z70-80 > shield z66)
GUARD_CLIP_EXCESS_BY = {('shield', 'block'): 3500}
GRIP_ZONE = 56            # px radius around each gripping hand excluded from the clip test
EYE_MIN = 0.80
W = H = 640
ARM_TILES = ('upper_arm_l', 'upper_arm_r', 'forearm_l', 'forearm_r')
EYE_RGB = np.array([0xFF, 0xE6, 0x5C])

_K = None
_C = None


def warp(src, M, nearest=False):
    inv = np.linalg.inv(M)
    return np.array(src.transform((W, H), Image.Transform.AFFINE, tuple(inv[:2].flatten()),
                                  Image.Resampling.NEAREST if nearest else Image.Resampling.BICUBIC))


def init():
    global _K, _C
    _K = kit()
    _C = json.loads((ROOT / 'animation' / 'clips-combat-v2.json').read_text())['clips']


def frame_metrics(K, pose, w):
    mats, items = K.layer_mats(pose, w)
    order = [i for _, i in items]
    wa = K.m['weapons'][w]['asset']
    alpha = {}
    for i in order:
        src = K.painted(i, K.hex_for(i, 'oxide'), res=1, wear=False)
        alpha[i] = warp(src, mats[i])[:, :, 3] > 127
    # face rect (head local) -> canvas
    x0, y0, x1, y1 = K.face_rect()
    fr = Image.new('L', (K.a['head']['width'], K.a['head']['height']), 0)
    from PIL import ImageDraw
    ImageDraw.Draw(fr).rectangle((x0, y0, x1, y1), fill=255)
    face = warp(fr.convert('RGBA') if False else Image.merge('RGBA', (fr, fr, fr, fr)), mats['head'], True)[:, :, 3] > 127
    weap = alpha[wa]
    face_px = int((weap & face).sum())
    # eyes
    him = np.array(K.painted('head', K.hex_for('head', 'oxide'), res=1, wear=False))
    em = (np.abs(him[:, :, :3].astype(int) - EYE_RGB).sum(2) <= 30) & (him[:, :, 3] > 127)
    emi = Image.fromarray((em * 255).astype(np.uint8), 'L')
    E = warp(Image.merge('RGBA', (emi, emi, emi, emi)), mats['head'], True)[:, :, 3] > 127
    cov = np.zeros((H, W), bool)
    for i in order[order.index('head') + 1:]:
        cov |= alpha[i]
    n = int(E.sum())
    eye = float((E & ~cov).sum() / n) if n else 0.0
    arms = np.zeros((H, W), bool)
    # a shield may cover its own carrying arm; everything else counts
    tiles = [t for t in ARM_TILES if not (w == 'shield' and t.endswith('_l'))]
    for i in tiles:
        arms |= alpha[i]
    # ignore the grip zones: a hand holding a haft overlaps its own wrist end by design
    yy, xx = np.mgrid[0:H, 0:W]
    spec = K.m['weapons'][w]['grips']
    hands = [g['hand'] for g in spec.values()]
    if w == 'shield':
        hands.append('hand_r')   # the free fist braces on the shield rim during block
    for h in hands:
        gx, gy = (mats[h] @ np.array([*K.a[h]['sockets']['grip'], 1.]))[:2]
        arms &= (xx - gx) ** 2 + (yy - gy) ** 2 > GRIP_ZONE ** 2
    clip_px = int((weap & arms).sum())
    body = np.zeros((H, W), bool)
    for i in order:
        if i != wa:
            body |= alpha[i]
    ys = np.where(body.any(1))[0]
    yw = np.where(weap.any(1))[0]
    return {'face_weapon_px': face_px, 'eye_visible': round(eye, 4), 'guard_clip_px': clip_px,
            'lowest_body': int(ys.max()) if len(ys) else -1, 'lowest_weapon': int(yw.max()) if len(yw) else -1}


def run_build(args):
    w, combo = args
    K, C = _K, _C
    K.set_combo(*combo)
    idle = C[w]['block']['frames'][0]
    base = frame_metrics(K, idle, w)
    out = {'weapon': w, 'combo': list(combo), 'idle': base, 'clips': {}}
    for name, cl in C[w].items():
        rows = []
        for fi, p in enumerate(cl['frames']):
            m = frame_metrics(K, p, w)
            m['grounded'] = cl['meta'][fi]['grounded']
            m['guard_clip_excess'] = m['guard_clip_px'] - base['guard_clip_px']
            rows.append(m)
        out['clips'][name] = rows
    return out


def evaluate(builds):
    fails = []
    checks = 0
    worst = {'face_weapon_px': 0, 'eye_visible': 1.0, 'guard_clip_excess': -10**9, 'ground_dev': 0, 'below': 0}
    for b in builds:
        tag = f"{b['weapon']}/{'-'.join(b['combo'])}"
        for name, rows in b['clips'].items():
            for fi, m in enumerate(rows):
                checks += 5
                if m['face_weapon_px'] > 0:
                    fails.append(f'{tag} {name} f{fi} face_weapon_px={m["face_weapon_px"]}')
                if m['eye_visible'] < EYE_MIN:
                    fails.append(f'{tag} {name} f{fi} eye_visible={m["eye_visible"]}')
                if m['guard_clip_excess'] > GUARD_CLIP_EXCESS_BY.get((b['weapon'], name), GUARD_CLIP_EXCESS):
                    fails.append(f'{tag} {name} f{fi} guard_clip_excess={m["guard_clip_excess"]}')
                if m['grounded'] and abs(m['lowest_body'] - (GY - 1)) > 3:
                    fails.append(f'{tag} {name} f{fi} grounded lowest_body={m["lowest_body"]}')
                if m['lowest_body'] > GY + 1 or m['lowest_weapon'] > GY + 1:
                    fails.append(f'{tag} {name} f{fi} below floor body={m["lowest_body"]} weapon={m["lowest_weapon"]}')
                worst['face_weapon_px'] = max(worst['face_weapon_px'], m['face_weapon_px'])
                worst['eye_visible'] = min(worst['eye_visible'], m['eye_visible'])
                worst['guard_clip_excess'] = max(worst['guard_clip_excess'], m['guard_clip_excess'])
                if m['grounded']:
                    worst['ground_dev'] = max(worst['ground_dev'], abs(m['lowest_body'] - (GY - 1)))
                worst['below'] = max(worst['below'], m['lowest_body'], m['lowest_weapon'])
    return checks, fails, worst


def main(weapons=WEAPONS, combos=COMBOS, write=True, procs=7):
    jobs = [(w, c) for w in weapons for c in combos]
    t = time.time()
    with Pool(procs, initializer=init) as pool:
        builds = pool.map(run_build, jobs, chunksize=1)
    checks, fails, worst = evaluate(builds)
    print(f'{len(builds)} builds, {checks} checks, {len(fails)} failures, {time.time() - t:.0f}s')
    print('worst', worst)
    for f in fails[:40]:
        print('  FAIL', f)
    if write:
        clips_sha = hashlib.sha256((ROOT / 'animation' / 'clips-combat-v2.json').read_bytes()).hexdigest()
        rep = {'clips_sha256': clips_sha, 'builds': len(builds), 'checks': checks, 'failures': fails,
               'worst': worst, 'thresholds': {'face_weapon_px': 0, 'eye_visible_min': EYE_MIN,
                                              'guard_clip_excess_max_px_1x': GUARD_CLIP_EXCESS, 'guard_clip_exceptions': {f'{k[0]}.{k[1]}': v for k, v in GUARD_CLIP_EXCESS_BY.items()},
                                              'ground_y': GY, 'grounded_tolerance_px': 3, 'floor_limit': GY + 1},
               'coverage': [[b['weapon'], b['combo']] for b in builds], 'detail': builds}
        (ROOT / 'validation').mkdir(exist_ok=True)
        (ROOT / 'validation' / 'qa-report.json').write_text(json.dumps(rep) + '\n')
    return builds, fails


if __name__ == '__main__':
    ws = sys.argv[1].split(',') if len(sys.argv) > 1 and sys.argv[1] != 'all' else WEAPONS
    cs = COMBOS
    if len(sys.argv) > 2 and sys.argv[2] == 'quick':
        cs = [('visor', 'chassis', 'stock', 'stock'), ('welder', 'boiler', 'heavy', 'piston'), ('can', 'slab', 'heavy', 'stock')]
    main(ws, cs, write=(len(sys.argv) <= 2))
