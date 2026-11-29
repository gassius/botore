"""Author ART-2 combat-v2 clips for all 7 weapons on the kit-v003.3 rig.

Task-space baking (same approach as A4 weapons bake_taskspace): every frame lerps the body
(root, torso, pelvis, head), the world grip + weapon angle, the free fist and both foot targets,
then IK-solves arms and legs. Frame 0 and the last frame of non-loop clips are the exact idle pose.
Output: animation/clips-combat-v2.json (same schema as the kit clips.json).
"""
from __future__ import annotations
import copy, json, math, sys
import numpy as np
from common import ROOT, FPS, WEAPONS, TWO_HAND, kit, base_clips
from ik import (Tpose, ease, solve_chain, grip_state, pt, ang, wrap180)

K = kit()
BASE = base_clips()
ARM_R = ['upper_arm_r', 'forearm_r', 'hand_r']
ARM_L = ['upper_arm_l', 'forearm_l', 'hand_l']
CLAMP_LOG = []


ELBOW_DROP = 18.0   # px: elbow must sit at least this far below its shoulder (keeps forearms off the visor)


def arm_ik(K, pose, w, side, pos, hand_ang, guess):
    from scipy.optimize import least_squares
    from ik import with_rots
    chain = [f'upper_arm_{side}', f'forearm_{side}', f'hand_{side}']
    end = f'hand_{side}'
    end_pt = K.a[end]['sockets']['grip']
    ua = K.a[f'upper_arm_{side}']

    def resid(x):
        m = K.matrices(with_rots(pose, dict(zip(chain, x))), w)
        e = list(pt(m[end], end_pt) - np.array(pos, float))
        e.append(wrap180(ang(m[end]) - hand_ang) * 0.8)
        sh = pt(m[f'upper_arm_{side}'], ua['pivot'])
        el = pt(m[f'upper_arm_{side}'], ua['sockets']['elbow'])
        drop = -12.0 if w in TWO_HAND else ELBOW_DROP
        if side == 'r':   # only the near arm draws over the head
            e.append(max(0.0, (sh[1] + drop) - el[1]) * 0.6)
        return e + [0.002 * (xi - gi) for xi, gi in zip(x, guess)]

    best = None
    for d in (0, -30, 30, -60, 60):
        r = least_squares(resid, np.array(guess, float) + d, max_nfev=300)
        # continuity first: keep the guess basin whenever it reaches the target
        if d == 0 and r.cost < 0.05:
            best = r
            break
        score = r.cost + 0.03 * float(np.abs(r.x - np.array(guess, float)).sum())
        if best is None or score < best_score - 1e-9:
            best, best_score = r, score
    q = with_rots(pose, {c: float(v) for c, v in zip(chain, best.x)})
    m = K.matrices(q, w)
    pe = float(np.linalg.norm(pt(m[end], end_pt) - np.array(pos, float)))
    ae = abs(wrap180(ang(m[end]) - hand_ang))
    return q, pe, ae


def weapon_to(K, pose, w, pos, wang, guess=None):
    spec = K.m['weapons'][w]['grips']['main']
    side = 'l' if spec['hand'] == 'hand_l' else 'r'
    return arm_ik(K, pose, w, side, pos, wang - spec['attach_angle'], guess)


def offhand(K, pose, w, guess=None):
    spec = K.m['weapons'][w]
    off = spec['grips']['off']
    wa = spec['asset']
    m = K.matrices(pose, w)
    target = pt(m[wa], K.a[wa]['sockets'][off['weapon_socket']])
    return arm_ik(K, pose, w, 'l', target, ang(m[wa]) - off['attach_angle'], guess)


def hand_to(K, pose, w, side, pos, hand_ang, guess=None):
    return arm_ik(K, pose, w, side, pos, hand_ang, guess)


def idle(w):
    return Tpose(BASE[w]['attack']['frames'][0])


def world_state(w, p):
    """Everything the baker lerps, measured on a pose."""
    m = K.matrices(p, w)
    spec = K.m['weapons'][w]
    main_side = 'l' if spec['grips']['main']['hand'] == 'hand_l' else 'r'
    free_side = None if w in TWO_HAND else ('r' if main_side == 'l' else 'l')
    g, wa = grip_state(K, p, w)
    st = {'grip': np.array(g), 'wang': wa, 'main': main_side, 'free': free_side}
    if free_side:
        h = 'hand_' + free_side
        st['fist'] = np.array(pt(m[h], K.a[h]['sockets']['grip']))
        st['fist_ang'] = ang(m[h])
    for s in 'lr':
        f = 'foot_' + s
        st['foot_' + s] = np.array(pt(m[f], K.a[f]['pivot']))
        st['foot_ang_' + s] = ang(m[f])
    return st


def body_of(p):
    return {'x': p['root']['x'], 'y': p['root']['y'],
            **{k: p['parts'].get(k, {}).get('rot', 0.0) for k in ('torso', 'pelvis', 'head')}}


class Key:
    def __init__(self, frame, label, kind='key', ease='ease-in-out', body=None, grip=None, wang=None,
                 fist=None, fist_ang=None, feet=None, lift=None, contact=False, exact=None, fk_arms=False):
        self.__dict__.update(locals())
        del self.__dict__['self']


def lerp_pose_u(a, b, t):
    """Joint-space lerp; rotations are already continuity-unwrapped so plain lerp is safe."""
    p = Tpose(a)
    p['root']['x'] = a['root']['x'] + (b['root']['x'] - a['root']['x']) * t
    p['root']['y'] = a['root']['y'] + (b['root']['y'] - a['root']['y']) * t
    for k in set(a['parts']) | set(b['parts']):
        ra = a['parts'].get(k, {}).get('rot', 0.0)
        rb = b['parts'].get(k, {}).get('rot', 0.0)
        p['parts'][k] = {'rot': ra + (rb - ra) * t}
    return p


def unwrap_to(q, ref):
    for c in q['parts']:
        if c in ref['parts']:
            q['parts'][c]['rot'] = ref['parts'][c]['rot'] + wrap180(q['parts'][c]['rot'] - ref['parts'][c]['rot'])
    return q


def plant_feet(w, q, targets, guess_pose):
    for s, tgt in targets.items():
        fid = 'foot_' + s
        chain = ['thigh_' + s, 'shin_' + s, fid]
        rots, pe4, _ = solve_chain(K, q, w, chain, fid, K.a[fid]['pivot'], tuple(tgt), 0.0,
                                   guess=[guess_pose['parts'][c]['rot'] for c in chain], reg=0.002)
        for c, v in rots.items():
            q['parts'][c] = {'rot': v}
        if pe4 > 1.0:
            print(f'  WARN {w} foot_{s} pe={pe4:.2f}')
    return q


def solve_key(w, R, ist, ip, guess_pose, fk):
    """Full pose for one key: body, then arms by IK (reach-clamped), then planted feet."""
    two = w in TWO_HAND
    q = Tpose(guess_pose)
    body = R['body']
    q['root']['x'], q['root']['y'] = body['x'], body['y']
    for k_ in ('torso', 'pelvis', 'head'):
        q['parts'][k_] = {'rot': body[k_]}
    if fk:
        for c in ARM_L + ARM_R:
            q['parts'][c] = {'rot': ip['parts'][c]['rot']}
    else:
        grip, wang = np.array(R['grip'], float), R['wang']
        body_q = q
        main_chain = ARM_L if ist['main'] == 'l' else ARM_R
        for attempt in range(40):
            q, pe, ae = weapon_to(K, body_q, w, tuple(grip), wang, guess=[guess_pose['parts'][c]['rot'] for c in main_chain])
            pe2 = ae2 = 0.0
            if two:
                q, pe2, ae2 = two_hand_lock(w, q, guess_pose)
            if pe <= 0.6 and ae <= 1.5 and pe2 <= 0.6 and ae2 <= 1.5:
                break
            mm = K.matrices(body_q, w)
            main_bad = pe > 0.6 or ae > 1.5
            side = ist['main'] if main_bad else 'l'
            sh = np.array(pt(mm['torso'], K.a['torso']['sockets']['shoulder_' + side]))
            if main_bad:
                d = grip - sh
                dn = np.linalg.norm(d)
                grip = sh + d / dn * (dn + (6 if dn < 90 else -6))
            else:
                grip = grip + 0.06 * (sh - grip)
        if attempt:
            CLAMP_LOG.append((w, R['k'].label, attempt))
        if pe > 1.0 or ae > 2.0 or pe2 > 1.0 or ae2 > 2.0:
            print(f'  WARN {w} key {R["k"].label} pe={pe:.2f} ae={ae:.2f} off pe={pe2:.2f} ae={ae2:.2f}')
        if ist['free']:
            s = ist['free']
            q, pe3, _ = hand_to(K, q, w, s, tuple(R['fist']), R['fist_ang'],
                                guess=[guess_pose['parts'][c]['rot'] for c in (ARM_L if s == 'l' else ARM_R)])
    q = plant_feet(w, q, {'l': R['foot_l'], 'r': R['foot_r']}, guess_pose)
    return unwrap_to(q, guess_pose)


def two_hand_lock(w, q, g):
    """Lock the off-hand on grip_off while keeping both arms as close as possible to the joint-space lerp."""
    from scipy.optimize import least_squares
    from ik import with_rots
    q0, pe, ae = offhand(K, q, w, guess=[g['parts'][c]['rot'] for c in ARM_L])
    if pe < 0.5 and ae < 1.0:
        return q0, pe, ae
    spec = K.m['weapons'][w]; off = spec['grips']['off']; wa = spec['asset']
    chain = ARM_R + ARM_L
    x0 = np.array([g['parts'][c]['rot'] for c in chain], float)

    def resid(x):
        m = K.matrices(with_rots(q, dict(zip(chain, x))), w)
        t = pt(m[wa], K.a[wa]['sockets'][off['weapon_socket']])
        h = pt(m['hand_l'], K.a['hand_l']['sockets']['grip'])
        e = list((h - t) * 3.0)
        e.append(wrap180(ang(m['hand_l']) - (ang(m[wa]) - off['attach_angle'])) * 2.0)
        return e + list(0.15 * (x - x0))
    r = least_squares(resid, x0, max_nfev=600)
    q1 = with_rots(q, {c: float(v) for c, v in zip(chain, r.x)})
    m = K.matrices(q1, w)
    t = pt(m[wa], K.a[wa]['sockets'][off['weapon_socket']]); h = pt(m['hand_l'], K.a['hand_l']['sockets']['grip'])
    q1, pe, ae = offhand(K, q1, w, guess=[q1['parts'][c]['rot'] for c in ARM_L])  # exact snap from the near solution
    return q1, pe, ae


def bake(w, keys, loop=False, n_override=None):
    ip = idle(w)
    ip['parts'].setdefault('pelvis', {'rot': 0.0})
    ist = world_state(w, ip)
    two = w in TWO_HAND
    R = []
    for k in keys:
        if k.exact == 'idle':
            R.append({'k': k, 'exact': ip, 'foot_l': ist['foot_l'], 'foot_r': ist['foot_r']})
            continue
        b0 = body_of(ip); db = k.body or {}
        body = {'x': b0['x'] + db.get('x', 0), 'y': b0['y'] + db.get('y', 0),
                'torso': b0['torso'] + db.get('torso', 0),
                'pelvis': b0.get('pelvis', 0) + db.get('pelvis', -0.5 * db.get('torso', 0)),
                'head': b0['head'] + db.get('head', 0)}
        grip = ist['grip'] + np.array(k.grip['d']) if (k.grip and 'd' in k.grip) else (np.array(k.grip['abs'], float) if k.grip else ist['grip'])
        wang = ist['wang'] + k.wang['d'] if (k.wang and 'd' in k.wang) else (k.wang['abs'] if k.wang else ist['wang'])
        fist = fist_ang = None
        if ist['free']:
            fist = ist['fist'] + np.array(k.fist['d']) if (k.fist and 'd' in k.fist) else (np.array(k.fist['abs'], float) if k.fist else ist['fist'])
            fist_ang = ist['fist_ang'] + (k.fist_ang or 0)
        feet = k.feet or {}
        R.append({'k': k, 'exact': None, 'body': body, 'grip': grip, 'wang': wang, 'fist': fist, 'fist_ang': fist_ang,
                  'foot_l': ist['foot_l'] + np.array(feet.get('l', (0, 0))),
                  'foot_r': ist['foot_r'] + np.array(feet.get('r', (0, 0)))})
    # solve every key in sequence (continuity guess = previous solved key)
    solved = []
    prev = ip
    for r in R:
        if r['exact'] is not None:
            q = unwrap_to(Tpose(r['exact']), prev)
        else:
            q = solve_key(w, r, ist, ip, prev, r['k'].fk_arms)
        solved.append(q)
        prev = q
    n = n_override or (keys[-1].frame + 1)
    frames, meta = [None] * n, [None] * n
    key_at = {k.frame: i for i, k in enumerate(keys)}
    for f in range(n):
        if f in key_at:
            i = key_at[f]
            q = Tpose(solved[i])
            kq = keys[i]
            lab = f'{"breakdown" if kq.kind == "breakdown" else "key"}:{kq.label}'
            frames[f] = q
            meta[f] = {'label': lab, 'ease_in': None if f == 0 else kq.ease, 'grounded': True, 'hit_stop': False}
            continue
        i = max(j for j, k in enumerate(keys) if k.frame < f) + 1
        ka, kb = keys[i - 1], keys[i]
        u = (f - ka.frame) / (kb.frame - ka.frame)
        t = ease(u, kb.ease)
        q = lerp_pose_u(solved[i - 1], solved[i], t)
        # feet: lerped world targets + lift arc, re-planted (no foot skate)
        tg = {}
        for s in 'lr':
            tgt = R[i - 1]['foot_' + s] + (R[i]['foot_' + s] - R[i - 1]['foot_' + s]) * t
            lift = (kb.lift or {}).get(s, 0)
            tg[s] = tgt + np.array([0, -lift * math.sin(math.pi * u)])
        g = Tpose(q)
        q = plant_feet(w, q, tg, g)
        if two:
            q, pe2, ae2 = two_hand_lock(w, q, g)
            if pe2 > 1.0 or ae2 > 2.0:
                print(f'  WARN {w} f{f} off-hand relock pe={pe2:.2f} ae={ae2:.2f}')
        q = unwrap_to(q, g)
        frames[f] = q
        lifted = any((kb.lift or {}).get(s, 0) > 0 for s in 'lr')
        meta[f] = {'label': 'inbetween', 'ease_in': kb.ease, 'grounded': not lifted, 'hit_stop': False}
    for p in frames:
        p['parts'].setdefault('pelvis', {'rot': 0.0})
        p['root']['x'] = round(float(p['root']['x']), 3)
        p['root']['y'] = round(float(p['root']['y']), 3)
        for v in p['parts'].values():
            v['rot'] = round(float(v['rot']), 3)
    out = {'frames': frames, 'meta': meta,
           'keys': [{'frame': k.frame, 'label': k.label, 'ease': k.ease, 'kind': k.kind,
                     **({'contact': True} if k.contact else {})} for k in keys],
           'events': None, 'loop': loop, 'fx': []}
    c = [k.frame for k in keys if k.contact]
    if c:
        out['events'] = {'contact_frame': c[0], 'hit_stop_frames': []}
    return out


# ------------------------------------------------------------------ guard targets per weapon
# absolute world targets in rig px (640 frame, y down); weapon angle: 0 = pointing up, + = toward opponent
# v1.1: +6 pt (~15 rig px) lift across the torso vs v1; 2H also rises to chest
# and is a little more vertical so the weapon head actually goes up (v1's 62°
# cancelled most of the grip raise). Lean-back is applied in block().
GUARD = {
    'sword':  {'grip': (448, 217), 'wang': 6,   'fist': (330, 243), 'fist_ang': -40},
    'mace':   {'grip': (448, 217), 'wang': 6,   'fist': (330, 243), 'fist_ang': -40},
    'dagger': {'grip': (446, 207), 'wang': 148, 'fist': (330, 243), 'fist_ang': -40},
    'axe':    {'grip': (436, 210), 'wang': 54},
    'hammer': {'grip': (436, 210), 'wang': 54},
    'spear':  {'grip': (436, 210), 'wang': 56},
    'shield': {'grip': (352, 275), 'wang': -30, 'fist': (426, 255), 'fist_ang': 0},
}


def g_abs(w, dx=0, dy=0, dang=0, fdx=0, fdy=0, slump=None):
    g = GUARD[w]
    kw = {'grip': {'abs': (g['grip'][0] + dx, g['grip'][1] + dy)}, 'wang': {'abs': g['wang'] + dang}}
    if 'fist' in g:
        kw['fist'] = {'abs': (g['fist'][0] + fdx, g['fist'][1] + fdy)}
        kw['fist_ang'] = 0   # delta vs the idle fist angle
    return kw


def block(w):
    # two-handers and the shield brace INTO the guard (torso forward keeps the rear hand in reach)
    # v1.1: lean back 2.5° more so the reduced-motion still reads as a guard
    tb = 3 if w in TWO_HAND else (8 if w == 'shield' else 0)
    lean = tb - 2.5
    return bake(w, [
        Key(0, 'idle', exact='idle'),
        Key(2, 'guard', ease='ease-out', body={'x': -4, 'y': 6, 'torso': -4 + lean, 'head': 5}, **g_abs(w)),
        Key(3, 'impact', ease='linear', contact=True, body={'x': -14, 'y': 10, 'torso': -9 + lean, 'head': 1},
            feet={'r': (-8, 0)}, **g_abs(w, -14, 5, -3, -10, 3)),
        Key(5, 'absorb', kind='breakdown', ease='ease-out', body={'x': -11, 'y': 13, 'torso': -7 + lean, 'head': 4},
            feet={'r': (-8, 0)}, **g_abs(w, -10, 7, -2, -8, 4)),
        Key(7, 'guard_hold', kind='breakdown', ease='ease-in-out', body={'x': -7, 'y': 9, 'torso': -5 + lean, 'head': 5},
            feet={'r': (-8, 0)}, **g_abs(w, -5, 3, -1, -4, 2)),
        Key(10, 'idle', ease='ease-in-out', exact='idle'),
    ])


def pull_in(w):
    """Weapon tucked toward the body during the avoid clips (deltas vs idle)."""
    if w == 'shield':
        return {'grip': {'d': (-22, 10)}, 'wang': {'d': -6}, 'fist': {'d': (8, -2)}}
    if w in TWO_HAND:
        return {'grip': {'d': (-22, -16)}, 'wang': {'d': -14}}
    if w == 'dagger':
        return {'grip': {'d': (-12, 10)}, 'wang': {'d': 10}, 'fist': {'d': (6, -10)}}
    return {'grip': {'d': (-26, -10)}, 'wang': {'d': -12}, 'fist': {'d': (6, -10)}}


def avoid_dodge(w):
    pi = pull_in(w)
    return bake(w, [
        Key(0, 'idle', exact='idle'),
        Key(2, 'load', kind='breakdown', ease='ease-in', body={'x': 5, 'y': 9, 'torso': 4, 'head': -2},
            **({'grip': {'d': (12, 10)}} if w == 'dagger' else {})),
        Key(5, 'sidestep', ease='ease-out', body={'x': -66, 'y': 6, 'torso': -14, 'head': 8},
            feet={'l': (-56, 0), 'r': (-48, 0)}, lift={'l': 18}, **pi),
        Key(7, 'clear', kind='breakdown', ease='ease-in-out', body={'x': -68, 'y': 8, 'torso': -12, 'head': 7},
            feet={'l': (-56, 0), 'r': (-48, 0)}, **pi),
        Key(11, 'idle', ease='ease-in-out', exact='idle', lift={'r': 12}),
    ])


def avoid_reflex(w):
    pi = pull_in(w)
    half = {k: ({'d': tuple(np.array(v['d']) * 0.5)} if isinstance(v['d'], tuple) else {'d': v['d'] * 0.5}) for k, v in pi.items()}
    return bake(w, [
        Key(0, 'idle', exact='idle'),
        # v1.1: moderate bump (~25%); the REFLEX! callout already carries the read
        Key(2, 'snap', ease='ease-out', body={'x': -23, 'y': 4, 'torso': -18, 'head': -27}, **half),
        Key(3, 'snap_hold', kind='breakdown', ease='ease-out', body={'x': -24, 'y': 4, 'torso': -19, 'head': -30}, **half),
        Key(6, 'idle', ease='ease-in-out', exact='idle'),
    ])


def slump(w):
    if w == 'shield':
        return {'grip': {'d': (6, 30)}, 'wang': {'d': -6}, 'fist': {'d': (-6, 26)}}
    if w in TWO_HAND:
        return {'grip': {'d': (-6, 34)}, 'wang': {'d': 22}}
    if w == 'dagger':
        return {'grip': {'d': (24, 44)}, 'wang': {'d': 4}, 'fist': {'d': (6, 22)}}
    return {'grip': {'d': (-8, 34)}, 'wang': {'d': 26}, 'fist': {'d': (6, 22)}}


TIRED_BODY = {'x': -2, 'y': 19, 'torso': 11, 'head': 16}


def tired_head(w):
    # two-handers: a smaller head drop keeps the visor clear of the heavy pauldron (z70 over the head)
    return 7 if w in TWO_HAND else TIRED_BODY['head']


def tired_idle(w):
    n = 36
    sl = slump(w)
    keys = []
    for f in range(n + 1):
        ph = 2 * math.pi * f / n
        b = {'x': TIRED_BODY['x'], 'y': TIRED_BODY['y'] + 5 * math.sin(ph),
             'torso': TIRED_BODY['torso'] + 2.0 * math.sin(ph - 0.6),
             'head': tired_head(w) + 3.0 * math.sin(ph - 1.3)}
        kw = copy.deepcopy(sl)
        kw['grip']['d'] = (sl['grip']['d'][0], sl['grip']['d'][1] + 6 * math.sin(ph - 0.4))
        kw['wang']['d'] = sl['wang']['d'] + 2.5 * math.sin(ph - 0.8)
        if 'fist' in kw:
            kw['fist']['d'] = (sl['fist']['d'][0], sl['fist']['d'][1] + 5 * math.sin(ph - 0.5))
        lab = {0: 'tired', 9: 'exhale', 18: 'low', 27: 'inhale'}.get(f, f'_{f}')
        keys.append(Key(f, lab, kind='key' if f == 0 else 'breakdown', ease='linear', body=b, **kw))
    clip = bake(w, keys, n_override=n + 1)
    # drop the duplicated seam frame (frame n == frame 0), keep labels only for named beats
    clip['frames'] = clip['frames'][:n]
    clip['meta'] = clip['meta'][:n]
    for i, m in enumerate(clip['meta']):
        if m['label'].endswith(f':_{i}'):
            m['label'] = 'inbetween'
        m['ease_in'] = None if i == 0 else 'linear'
    clip['keys'] = [k for k in clip['keys'] if not k['label'].startswith('_') and k['frame'] < n]
    clip['loop'] = True
    return clip


def tired_trans(w, inward=True):
    sl = slump(w)
    tb = {'x': TIRED_BODY['x'], 'y': TIRED_BODY['y'], 'torso': TIRED_BODY['torso'] - 2.0 * math.sin(0.6),
          'head': tired_head(w) - 3.0 * math.sin(1.3)}
    kw = copy.deepcopy(sl)
    kw['grip']['d'] = (sl['grip']['d'][0], sl['grip']['d'][1] - 6 * math.sin(0.4))
    kw['wang']['d'] = sl['wang']['d'] - 2.5 * math.sin(0.8)
    if 'fist' in kw:
        kw['fist']['d'] = (sl['fist']['d'][0], sl['fist']['d'][1] - 5 * math.sin(0.5))
    if inward:
        return bake(w, [Key(0, 'idle', exact='idle'), Key(6, 'tired', ease='ease-in-out', body=tb, **kw)])
    return bake(w, [Key(0, 'tired', body=tb, **kw), Key(6, 'idle', ease='ease-in-out', exact='idle')])


def shaken(w):
    n = 12
    keys = [Key(0, 'idle', exact='idle')]
    for f in range(1, n - 1):
        t = f / (n - 1)
        env = math.sin(math.pi * t) ** 0.7 * (1 - 0.35 * t)
        s1 = math.sin(2 * math.pi * 2.0 * t)
        s2 = math.sin(2 * math.pi * 2.0 * t - 0.9)
        # v1.1: roughly double the v1 wobble so it reads at phone size
        b = {'x': 14 * math.sin(2 * math.pi * 2.0 * t + 0.5) * env, 'y': 10 * env,
             'torso': -18 * s1 * env, 'head': (22 if w == 'dagger' else 30) * s2 * env}
        lab = {3: 'wobble_a', 6: 'wobble_b', 8: 'wobble_c'}.get(f, f'_{f}')
        kw = {'grip': {'d': (12, 16)}} if w == 'dagger' else {}
        keys.append(Key(f, lab, kind='breakdown', ease='linear', body=b, fk_arms=(w != 'dagger'), **kw))
    keys.append(Key(n - 1, 'idle', ease='linear', exact='idle'))
    clip = bake(w, keys)
    for i, m in enumerate(clip['meta']):
        if ':_' in m['label']:
            m['label'] = 'inbetween'
    clip['keys'] = [k for k in clip['keys'] if not k['label'].startswith('_')]
    return clip


BUILDERS = {'block': block, 'avoid_dodge': avoid_dodge, 'avoid_reflex': avoid_reflex,
            'tired_idle': tired_idle, 'shaken': shaken,
            'tired_in': lambda w: tired_trans(w, True), 'tired_out': lambda w: tired_trans(w, False)}


def main(only=None, weapons=WEAPONS):
    out_path = ROOT / 'animation' / 'clips-combat-v2.json'
    out_path.parent.mkdir(exist_ok=True)
    doc = json.loads(out_path.read_text()) if out_path.exists() else {'clips': {}}
    clips = doc.get('clips', {})
    for w in weapons:
        clips.setdefault(w, {})
        for name, fn in BUILDERS.items():
            if only and name not in only:
                continue
            print('bake', w, name, flush=True)
            clips[w][name] = fn(w)
    doc = {'version': 'combat-v2-fx-v1.1', 'base_kit': 'v003.3', 'fps': FPS,
           'format': json.loads((ROOT.parent / '2026-11-17-kit-v003/v003.3/kit-v003.3/animation/clips.json').read_text())['format'],
           'clips': {w: clips[w] for w in WEAPONS if w in clips}}
    out_path.write_text(json.dumps(doc, indent=1) + '\n')
    print('wrote', out_path)


if __name__ == '__main__':
    only = sys.argv[1].split(',') if len(sys.argv) > 1 and sys.argv[1] != 'all' else None
    ws = sys.argv[2].split(',') if len(sys.argv) > 2 else WEAPONS
    main(only, ws)
