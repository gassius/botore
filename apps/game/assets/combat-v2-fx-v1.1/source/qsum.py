import sys, collections
sys.argv=[sys.argv[0]]+sys.argv[1:]
import qa
ws = sys.argv[1].split(',') if len(sys.argv)>1 and sys.argv[1]!='all' else qa.WEAPONS
mode = sys.argv[2] if len(sys.argv)>2 else 'quick'
cs = qa.COMBOS if mode=='full' else [('visor','chassis','stock','stock'),('welder','boiler','heavy','piston'),('can','slab','heavy','stock')]
builds, fails = qa.main(ws, cs, write=(mode=='full'))
c=collections.Counter()
for f in fails:
    parts=f.split(); c[(parts[0].split('/')[0], parts[1], parts[3].split('=')[0])]+=1
for k,v in sorted(c.items()): print(k,v)
# per clip worst for visibility
import collections as C2
worst=C2.defaultdict(lambda: [0,1.0,-1e9])
for b in builds:
    for n,rows in b['clips'].items():
        k=(b['weapon'],n)
        for m in rows:
            worst[k][0]=max(worst[k][0],m['face_weapon_px']); worst[k][1]=min(worst[k][1],m['eye_visible']); worst[k][2]=max(worst[k][2],m['guard_clip_excess'])
for k,v in sorted(worst.items()): print(k, 'face',v[0],'eye',round(v[1],3),'clipx',v[2])
