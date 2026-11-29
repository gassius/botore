import sys, json, numpy as np
from multiprocessing import Pool
import author as A, qa
A.ELBOW_DROP = float(sys.argv[2]) if len(sys.argv) > 2 else A.ELBOW_DROP
from ik import Tpose
w = sys.argv[1]
def job(args):
    wang, gx = args
    K = A.K
    ip = A.idle(w); ist = A.world_state(w, ip)
    res = []
    for gy in range(180, 252, 8):
        q = Tpose(ip); q['root']['x'] += -14; q['root']['y'] += 10; q['parts']['torso']['rot'] += -1; q['parts']['head']['rot'] += 1
        g = [ip['parts'][c]['rot'] for c in A.ARM_R]
        q1, pe, ae = A.weapon_to(K, q, w, (gx, gy), wang, g)
        if pe > 0.6 or ae > 1.5: continue
        q2, pe2, ae2 = A.offhand(K, q1, w, [ip['parts'][c]['rot'] for c in A.ARM_L])
        if pe2 > 0.6 or ae2 > 1.5: continue
        m = qa.frame_metrics(K, q2, w)
        res.append((wang, gx, gy, m['face_weapon_px'], m['eye_visible'], m['guard_clip_px']))
    return res
if __name__ == '__main__':
    jobs = [(a, x) for a in range(40, 100, 6) for x in range(380, 470, 8)]
    with Pool(7) as p:
        out = sum(p.map(job, jobs), [])
    ok = [r for r in out if r[3] == 0 and r[4] >= 0.9]
    ok.sort(key=lambda r: (r[2], r[5]))
    print(len(out), 'reachable', len(ok), 'clean')
    for r in ok[:40]: print(r)
