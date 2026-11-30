/**
 * Confirm Fight face-off metrics — UI/UX sign-off 30 Nov 2026 (1amjtrf0x3g).
 *
 * Layout derives X from window width and mirrors about W/2 so 390 and 411
 * phones keep a fixed 76 pt VS gutter. Kit `size` is the 640×640 canvas width.
 *
 * Kit numbers match workshop-frame-v003.3 (`canvas`, `ground_y`) — literals so
 * this module stays free of the assembler / RN graph.
 */

/** Workshop Frame kit-v003.3 rig canvas width. */
const KIT_CANVAS = 640;
/** Workshop Frame kit-v003.3 `ground_y` (sole line in rig px). */
const KIT_GROUND_Y = 495;
/** Idle head sprite top in rig px (assembleBot idle). */
const KIT_IDLE_HEAD_TOP = 38;

/** Reference frame width from the sign-off (logical pt). */
export const FACE_OFF_REF_WIDTH = 390;

export const CONFIRM_FACE_OFF = {
  /** Full-width band under the status bar (pt). Sign-off: y 24–271 → 247. */
  bandHeight: 247,
  /** Minimum accepted opaque head→sole height (pt). */
  bodyHeightMin: 140,
  /** Target opaque body height range mid (pt). */
  bodyHeight: 142,
  /** BotAssembler `size` — kit canvas width in pt (sign-off K = 212). */
  bodySize: 212,
  /** Alias for bodySize (kit canvas on screen). */
  kitSize: 212,
  kitCanvas: KIT_CANVAS,
  kitGroundY: KIT_GROUND_Y,
  kitIdleHeadTop: KIT_IDLE_HEAD_TOP,
  /** Fixed VS gutter width (pt), centred on W/2. */
  vsGutter: 76,
  /** VS mark type size (pt). */
  vsFontSize: 30,
  /** Max VS glyph box (pt); ≥16 pt clear each side inside the gutter. */
  vsGlyphBoxMax: 44,
  /**
   * Shared ground line y within the band (feet + contact shadows).
   * Sign-off: ground at band y 229.
   */
  groundY: 229,
  /** VS badge vertical centre within the band. */
  vsCenterY: 110,
  /** Name plate size (sign-off 175×48). */
  plateWidth: 175,
  plateHeight: 48,
  /** Vertical rhythm between blocks (pt). */
  blockGap: 8,
  /** START FIGHT control height (pt). */
  startFightHeight: 56,
  /** START FIGHT label size (pt). */
  startFightFontSize: 18,
  /**
   * @deprecated Prefer faceOffLayout(width). Kept for tests that assert the
   * 390 reference centres (gutter 76 → left 119, right 271).
   */
  leftCenterX: FACE_OFF_REF_WIDTH / 2 - 76 / 2 - 212 / 2,
  rightCenterX: FACE_OFF_REF_WIDTH / 2 + 76 / 2 + 212 / 2,
} as const;

export type FaceOffLayout = {
  readonly width: number;
  readonly kitSize: number;
  readonly gutterLeft: number;
  readonly gutterRight: number;
  readonly leftCanvasX: number;
  readonly rightCanvasX: number;
  readonly leftCenterX: number;
  readonly rightCenterX: number;
  readonly plateLeftX: number;
  readonly plateRightX: number;
};

/**
 * Mirror layout about W/2. Sprites never enter the VS gutter; each kit canvas
 * parks its inner edge on the gutter edge (A1–A3).
 */
export function faceOffLayout(width: number): FaceOffLayout {
  const w = Math.max(width, 1);
  const K = CONFIRM_FACE_OFF.kitSize;
  const gutter = CONFIRM_FACE_OFF.vsGutter;
  const mid = w / 2;
  const gutterLeft = mid - gutter / 2;
  const gutterRight = mid + gutter / 2;
  const leftCanvasX = gutterLeft - K;
  const rightCanvasX = gutterRight;
  return {
    width: w,
    kitSize: K,
    gutterLeft,
    gutterRight,
    leftCanvasX,
    rightCanvasX,
    leftCenterX: leftCanvasX + K / 2,
    rightCenterX: rightCanvasX + K / 2,
    plateLeftX: 12,
    plateRightX: Math.max(12, w - 12 - CONFIRM_FACE_OFF.plateWidth),
  };
}

/** Scale from kit px → band pt for the shared face-off size. */
export function confirmFaceOffScale(): number {
  return CONFIRM_FACE_OFF.kitSize / CONFIRM_FACE_OFF.kitCanvas;
}

/** Kit canvas top (pt within the band) so soles sit on groundY. */
export function confirmFaceOffKitTop(): number {
  return CONFIRM_FACE_OFF.groundY - CONFIRM_FACE_OFF.kitGroundY * confirmFaceOffScale();
}

/** Sprite-box head→sole height at the shared scale (pt). */
export function confirmFaceOffVisibleBodyHeight(): number {
  return (CONFIRM_FACE_OFF.kitGroundY - CONFIRM_FACE_OFF.kitIdleHeadTop) * confirmFaceOffScale();
}
