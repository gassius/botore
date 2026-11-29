"""Coordinate-level checks on the clip data (no rendering)."""
import json, numpy as np
from common import ROOT, kit, base_clips
from ik import pt, wrap180
PARTS = None


def same_pose(a, b, tol=1e-3):
    if abs(a['root']['x'] - b['root']['x']) > tol or abs(a['root']['y'] - b['root']['y']) > tol:
        return False
    keys = set(a['parts']) | set(b['parts'])
    return all(abs(wrap180(a['parts'].get(k, {}).get('rot', 0) - b['parts'].get(k, {}).get('rot', 0))) <= tol for k in keys)


def run(C=None, K=None):
    K = K or kit(); B = base_clips()
    C = C or json.loads((ROOT / 'animation' / 'clips-combat-v2.json').read_text())['clips']
    rows = []
    for w, cs in C.items():
        idle = B[w]['attack']['frames'][0]
        for n, cl in cs.items():
            fr = cl['frames']
            seq = fr + [fr[0]] if cl['loop'] else fr
            mx, arg = 0.0, None
            for i in range(1, len(seq)):
                for p in seq[i]['parts']:
                    d = abs(seq[i]['parts'][p]['rot'] - seq[i - 1]['parts'][p]['rot'])
                    if cl['loop'] and i == len(seq) - 1:
                        d = abs(wrap180(d))
                    if d > mx:
                        mx, arg = d, (i, p)
            rootj = max(np.hypot(seq[i]['root']['x'] - seq[i - 1]['root']['x'], seq[i]['root']['y'] - seq[i - 1]['root']['y']) for i in range(1, len(seq)))
            off = 0.0
            if 'off' in K.m['weapons'][w]['grips']:
                wa = K.m['weapons'][w]['asset']
                for p in fr:
                    m = K.matrices(p, w)
                    t = pt(m[wa], K.a[wa]['sockets']['grip_off']); h = pt(m['hand_l'], K.a['hand_l']['sockets']['grip'])
                    off = max(off, float(np.linalg.norm(t - h)))
            nparts = {len(p['parts']) for p in fr}
            rows.append({'weapon': w, 'clip': n, 'frames': len(fr), 'max_deg_per_frame': round(mx, 2), 'at': arg,
                         'max_root_px_per_frame': round(float(rootj), 2), 'offhand_err_px': round(off, 3),
                         'starts_idle': same_pose(fr[0], idle) if n != 'tired_out' else None,
                         'ends_idle': same_pose(fr[-1], idle) if not cl['loop'] and n != 'tired_in' else None,
                         'parts_per_frame': sorted(nparts)})
    return rows


if __name__ == '__main__':
    for r in run():
        print(r)
