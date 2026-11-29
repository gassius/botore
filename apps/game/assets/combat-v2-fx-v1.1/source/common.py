"""Shared paths and kit loader for ART-2 combat-v2 clips. Read-only against every earlier pack."""
from __future__ import annotations
import json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
KIT = Path('/workspace/botore-art/2026-11-17-kit-v003/v003.3/kit-v003.3')
SHAPES = Path('/workspace/botore-art/2026-11-18-a4-shapes')
WEAPONS_PACK = Path('/workspace/botore-art/2026-11-18-a4-weapons')
PAINTS = Path('/workspace/botore-art/2026-11-18-a4-paints')
ENV = Path('/workspace/botore-art/2026-11-09-first-kit/environment-v001')
ICONS = Path('/workspace/botore-art/2026-11-28-attr-icons')
sys.path.insert(0, str(WEAPONS_PACK / 'source'))
from weaponkit import WeaponKit  # noqa: E402

FPS = 30
WEAPONS = ('sword', 'axe', 'dagger', 'mace', 'hammer', 'spear', 'shield')
TWO_HAND = ('axe', 'hammer', 'spear')
HEADS = ('visor', 'welder', 'can')
CHESTS = ('chassis', 'boiler', 'slab')
ARMS = ('stock', 'heavy')
LEGS = ('stock', 'piston')
COMBOS = [(h, c, a, l) for h in HEADS for c in CHESTS for a in ARMS for l in LEGS]

# ART-1 palette (v1.1, petrol #296D69 locked) + ink outline
PAL = json.loads((ICONS / 'palette.json').read_text())['palette']
INK = PAL['ink']

CLIP_SPECS = {
    # name: (min_ms, max_ms, loop)
    'block': (300, 400, False),
    'avoid_dodge': (350, 450, False),
    'avoid_reflex': (200, 260, False),
    'tired_idle': (1200, 1200, True),
    'shaken': (400, 400, False),
    'tired_in': (150, 300, False),
    'tired_out': (150, 300, False),
}
REQUIRED_CLIPS = ('block', 'avoid_dodge', 'avoid_reflex', 'tired_idle', 'shaken')


def frames_for_ms(ms):
    return round(ms * FPS / 1000)


def kit():
    K = WeaponKit()
    return K


def base_clips():
    """Kit v003.3 + A4 weapons clips (= the repo's clips.json @ 5ff8ed5)."""
    a = json.loads((KIT / 'animation' / 'clips.json').read_text())['clips']
    b = json.loads((WEAPONS_PACK / 'animation' / 'clips.json').read_text())['clips']
    out = dict(a)
    out.update(b)
    return out
