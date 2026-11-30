"""Writes manifest.json + SHA256SUMS, runs the validator, then zips the pack (excludes _wip, NOTES.md, caches)."""
import hashlib, json, subprocess, sys, zipfile
from pathlib import Path
from common import ROOT, WEAPONS, COMBOS, CLIP_SPECS, FPS
ZIP = ROOT / 'Botore-ART2-combat-v2-fx-v1.1.zip'
SKIP_DIRS = {'_wip', '__pycache__', 'archive'}
SKIP_FILES = {'NOTES.md', 'SHA256SUMS', ZIP.name, 'validator-output.txt',
              'Botore-ART2-combat-v2-fx-v1.zip'}


def files():
    for p in sorted(ROOT.rglob('*')):
        rel = p.relative_to(ROOT)
        if p.is_dir() or SKIP_DIRS & set(rel.parts) or p.name in SKIP_FILES:
            continue
        yield rel


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


C = json.loads((ROOT / 'animation' / 'clips-combat-v2.json').read_text())
qa = json.loads((ROOT / 'validation' / 'qa-report.json').read_text())
man = {
    'pack': 'Botore-ART2-combat-v2-fx', 'version': 'combat-v2-fx-v1.1', 'ticket': '1amjtrf0qt3', 'date': '2026-11-28',
    'base_kit': 'v003.3', 'fps': FPS, 'weapons': list(WEAPONS), 'shape_combos': len(COMBOS),
    'clips_file': 'animation/clips-combat-v2.json', 'clips_sha256': sha(ROOT / 'animation' / 'clips-combat-v2.json'),
    'clips': {n: {'frames': len(C['clips']['sword'][n]['frames']), 'duration_ms': round(len(C['clips']['sword'][n]['frames']) * 1000 / FPS, 1),
                  'spec_ms': list(CLIP_SPECS[n][:2]), 'loop': CLIP_SPECS[n][2],
                  'contact_frame': (C['clips']['sword'][n].get('events') or {}).get('contact_frame')} for n in CLIP_SPECS},
    'fx': {'crit_flash': 'fx/crit/crit.json'}, 'reduced_motion': 'reduced-motion/reduced-motion.json',
    'previews': 'previews/', 'qa': {'builds': qa['builds'], 'checks': qa['checks'], 'failures': len(qa['failures']), 'worst': qa['worst']},
    'palette': 'ART-1 v1.1 (petrol #296D69 locked), 2 pt ink outline on FX',
}
(ROOT / 'manifest.json').write_text(json.dumps(man, indent=1) + '\n')
fl = list(files())
(ROOT / 'SHA256SUMS').write_text(''.join(f'{sha(ROOT / f)}  {f.as_posix()}\n' for f in fl))
r = subprocess.run([sys.executable, str(ROOT / 'source' / 'validate.py')], capture_output=True, text=True)
print(r.stdout[-3000:])
if r.returncode:
    sys.exit('validator failed; not zipping')
(ROOT / 'validation' / 'validator-output.txt').write_text(r.stdout)  # informational, not in SHA256SUMS
ZIP.unlink(missing_ok=True)
with zipfile.ZipFile(ZIP, 'w', zipfile.ZIP_DEFLATED) as z:
    for f in fl + [Path('SHA256SUMS'), Path('validation/validator-output.txt')]:
        z.write(ROOT / f, f'Botore-ART2-combat-v2-fx-v1.1/{f.as_posix()}')
print(ZIP, sha(ZIP), len(fl) + 2, 'files')
