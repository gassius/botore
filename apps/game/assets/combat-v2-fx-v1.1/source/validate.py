"""ART-2 combat-v2-fx pack validator.  python3 source/validate.py   (exit 0 = pass)

Checks: clip schema/fps, durations in the ticket ranges, frame counts, start/end at idle, loop seam,
coverage of 7 weapons x 36 shape combos (raster QA report bound to the clips sha256), motion limits,
2H off-hand lock, crit timing, PNG transparency, naming, previews, reduced-motion stills, SHA256SUMS."""
import hashlib, json, re, sys
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from common import CLIP_SPECS, REQUIRED_CLIPS, WEAPONS, COMBOS, FPS  # noqa: E402

RES = {'pass': 0, 'fail': 0}
FAILS = []
MAX_DEG_PER_FRAME = 120.0     # guard snap; kit's own axe attack hits 177
MAX_ROOT_PX_PER_FRAME = 45.0  # kit dodge: 43.6
NAME = re.compile(r'^[a-z0-9@_\-.]+$')


def ok(cond, what):
    RES['pass' if cond else 'fail'] += 1
    if not cond:
        FAILS.append(what)
    return cond


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def main():
    cp = ROOT / 'animation' / 'clips-combat-v2.json'
    doc = json.loads(cp.read_text())
    ok(doc.get('fps') == FPS, 'fps == 30')
    C = doc['clips']
    ok(set(C) == set(WEAPONS), 'all 7 weapons present')
    table = {}
    for w in WEAPONS:
        for n, (lo, hi, loop) in CLIP_SPECS.items():
            cl = C[w].get(n)
            if not ok(cl is not None, f'{w}.{n} present'):
                continue
            nf = len(cl['frames'])
            ms = nf * 1000 / FPS
            table.setdefault(n, set()).add((nf, round(ms, 1)))
            ok(lo - 1e-6 <= ms <= hi + 1e-6, f'{w}.{n} duration {ms:.1f} ms in [{lo},{hi}]')
            ok(len(cl['meta']) == nf, f'{w}.{n} meta per frame')
            ok(bool(cl['loop']) == loop, f'{w}.{n} loop flag')
            ok(all(k['frame'] < nf for k in cl['keys']), f'{w}.{n} keys inside clip')
            for i, f in enumerate(cl['frames']):
                ok(set(f) == {'root', 'parts'} and all(set(v) == {'rot'} for v in f['parts'].values()),
                   f'{w}.{n} f{i} pose schema')
            if n == 'block':
                ev = cl.get('events') or {}
                ok(isinstance(ev.get('contact_frame'), int) and 0 < ev['contact_frame'] < nf, f'{w}.block contact_frame')
                ok(ev.get('hit_stop_frames') == [], f'{w}.block no baked hit-stop (engine freezes both bots)')
    # all weapons share frame counts per clip
    for n, s in table.items():
        ok(len(s) == 1, f'{n}: same frame count for every weapon ({s})')
    # motion
    import motion_check
    for r in motion_check.run(C=C):
        tag = f"{r['weapon']}.{r['clip']}"
        ok(r['max_deg_per_frame'] <= MAX_DEG_PER_FRAME, f"{tag} max {r['max_deg_per_frame']} deg/frame <= {MAX_DEG_PER_FRAME}")
        ok(r['max_root_px_per_frame'] <= MAX_ROOT_PX_PER_FRAME, f"{tag} root speed {r['max_root_px_per_frame']} px/frame")
        ok(r['offhand_err_px'] <= 0.5, f"{tag} 2H off-hand on grip_off ({r['offhand_err_px']} px)")
        if r['starts_idle'] is not None and r['clip'] != 'tired_idle':
            ok(r['starts_idle'], f'{tag} starts at idle')
        if r['ends_idle'] is not None:
            ok(r['ends_idle'], f'{tag} ends at idle')
        ok(len(r['parts_per_frame']) == 1, f'{tag} constant part set')
    # tired chain: tired_in -> tired_idle (loop) -> tired_out joins without a pop
    from motion_check import same_pose
    for w in WEAPONS:
        ti = C[w]['tired_idle']['frames']
        ok(same_pose(C[w]['tired_in']['frames'][-1], ti[0], tol=0.5), f'{w} tired_in ends on tired_idle f0')
        ok(same_pose(C[w]['tired_out']['frames'][0], ti[0], tol=0.5), f'{w} tired_out starts on tired_idle f0')
    # raster QA coverage (rendered by qa.py)
    qa = json.loads((ROOT / 'validation' / 'qa-report.json').read_text())
    ok(qa['clips_sha256'] == sha(cp), 'qa-report.json was run on these exact clips (sha256)')
    cov = {(w, tuple(c)) for w, c in qa['coverage']}
    need = {(w, c) for w in WEAPONS for c in COMBOS}
    ok(cov == need, f'QA coverage 7 weapons x {len(COMBOS)} combos = {len(need)} builds (got {len(cov)})')
    ok(qa['failures'] == [], f"raster QA failures: {len(qa['failures'])}")
    ok(qa['checks'] > 0, 'raster QA ran')
    # crit fx
    cj = json.loads((ROOT / 'fx' / 'crit' / 'crit.json').read_text())
    ok(cj['frame_count'] * cj['frame_ms'] == cj['duration_ms'] == 120, 'crit 120 ms')
    sparks = [k for k in cj['layers'] if k.startswith('spark')]
    ok(len(sparks) == 2, 'crit: 2 spark sprites')
    pngs = sorted(ROOT.glob('fx*/**/*.png')) + sorted((ROOT / 'reduced-motion').glob('**/*.png'))
    for p in pngs:
        im = Image.open(p)
        ok(im.mode == 'RGBA', f'{p.relative_to(ROOT)} RGBA')
        a = im.getchannel('A')
        lo, hi = a.getextrema()
        ok(lo == 0 and hi > 0, f'{p.relative_to(ROOT)} transparent background + visible art')
        ok(im.getpixel((0, 0))[3] == 0, f'{p.relative_to(ROOT)} corner transparent')
    for f in cj['frames'] + cj['frames@2x']:
        ok((ROOT / f).exists(), f'crit frame {f} exists')
    # reduced motion: one still per state per weapon
    for w in WEAPONS:
        for n in REQUIRED_CLIPS:
            for sub in ('stills', 'stills@2x'):
                ok((ROOT / 'reduced-motion' / sub / f'rm-{n}-{w}.png').exists(), f'rm still {sub}/rm-{n}-{w}.png')
    for sub in ('stills', 'stills@2x'):
        ok((ROOT / 'reduced-motion' / sub / 'rm-crit_flash.png').exists(), f'rm crit still {sub}')
    # previews
    for n in list(REQUIRED_CLIPS) + ['crit_flash']:
        g = ROOT / 'previews' / 'gif' / f'{n}-phone-390x844.gif'
        if ok(g.exists(), f'preview {g.name}'):
            ok(Image.open(g).size == (390, 844), f'{g.name} 390x844')
    for n in REQUIRED_CLIPS:
        ok((ROOT / 'previews' / 'gif' / f'{n}-all-weapons.gif').exists(), f'matrix preview {n}')
    # naming (everything shipped)
    for p in ROOT.rglob('*'):
        rel = p.relative_to(ROOT)
        if rel.parts[0] in ('_wip', '__pycache__') or '__pycache__' in rel.parts or rel.suffix == '.zip':
            continue
        ok(bool(NAME.match(p.name)) or p.name in ('README.md', 'PROVENANCE.md', 'SHA256SUMS', 'NOTES.md'), f'name {rel}')
    # SHA256SUMS (if present)
    ss = ROOT / 'SHA256SUMS'
    if ss.exists():
        for line in ss.read_text().splitlines():
            h, f = line.split('  ', 1)
            ok((ROOT / f).exists() and sha(ROOT / f) == h, f'sha256 {f}')
    print(json.dumps({'pass': RES['pass'], 'fail': RES['fail'], 'frame_table': {k: sorted(v) for k, v in table.items()}}, indent=1))
    for f in FAILS[:60]:
        print('FAIL', f)
    return 1 if RES['fail'] else 0


if __name__ == '__main__':
    sys.exit(main())
