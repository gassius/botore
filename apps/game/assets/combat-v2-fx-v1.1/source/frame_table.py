"""Writes validation/frame-table.csv and validation/frame-table.md from the clips + crit json."""
import json
from common import ROOT, FPS, WEAPONS, CLIP_SPECS
C = json.loads((ROOT / 'animation' / 'clips-combat-v2.json').read_text())['clips']
crit = json.loads((ROOT / 'fx' / 'crit' / 'crit.json').read_text())
rows = [('clip', 'frames', 'fps', 'duration_ms', 'spec_ms', 'loop', 'key_frames', 'contact_frame', 'reduced_motion_frame')]
rm = json.loads((ROOT / 'reduced-motion' / 'reduced-motion.json').read_text())['frame_index']['sword']
for n, (lo, hi, loop) in CLIP_SPECS.items():
    cl = C['sword'][n]
    nf = len(cl['frames'])
    keys = ' '.join(f"f{k['frame']}:{k['label']}" for k in cl['keys'])
    ev = (cl.get('events') or {}).get('contact_frame', '')
    rows.append((n, nf, FPS, f'{nf * 1000 / FPS:.1f}', f'{lo}-{hi}' if lo != hi else str(lo), loop, keys, ev, rm.get(n, '')))
rows.append(('crit_flash (fx)', crit['frame_count'], f"{crit['frame_ms']} ms/frame", crit['duration_ms'], '120', False,
             'f0:pop f1:peak f2:ring+shards f3:fade', '', crit['reduced_motion_frame']))
(ROOT / 'validation' / 'frame-table.csv').write_text('\n'.join(','.join(f'"{c}"' if ' ' in str(c) else str(c) for c in r) for r in rows) + '\n')
md = ['| ' + ' | '.join(map(str, rows[0])) + ' |', '|' + '---|' * len(rows[0])]
md += ['| ' + ' | '.join(map(str, r)) + ' |' for r in rows[1:]]
(ROOT / 'validation' / 'frame-table.md').write_text('\n'.join(md) + '\n\nSame frame counts for all 7 weapons (validator-checked).\n')
print('\n'.join(md))
