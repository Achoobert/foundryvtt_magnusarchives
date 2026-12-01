import {HORROR_INTRUSION_RANGE_MAX, normalizeHorrorIntrusionRange} from "./horror-mode";

/** GM world settings that switch each overlay effect on or off. */
export interface HorrorOverlayToggles {
  readonly vignette: boolean;
  readonly blood: boolean;
  readonly static: boolean;
  readonly glitch: boolean;
}

export const ALL_HORROR_OVERLAY_EFFECTS: HorrorOverlayToggles = Object.freeze({
  vignette: true,
  blood: true,
  static: true,
  glitch: true
});

/** Horror level at which each effect first shows up. Level 1 is normal play, so nothing shows. */
export const HORROR_OVERLAY_THRESHOLDS = Object.freeze({
  vignette: 2,
  blood: 3,
  static: 6,
  glitch: 12
});

/**
 * One blood splat slot around the screen edge. x/y are viewport percentages for the splat's
 * centre, so a centre on an edge leaves half the splat off screen. size is in vmin at full
 * strength. Slots are ordered: corners first, then the long edges, so raising the level adds
 * splats and lowering it removes the newest ones without the rest jumping around.
 */
export interface BloodSlot {
  readonly x: number;
  readonly y: number;
  readonly rotate: number;
  readonly size: number;
  readonly flip: boolean;
}

export const BLOOD_SLOTS: readonly BloodSlot[] = Object.freeze([
  {x: 0, y: 0, rotate: 135, size: 46, flip: false},
  {x: 100, y: 100, rotate: -45, size: 50, flip: true},
  {x: 100, y: 0, rotate: 215, size: 40, flip: true},
  {x: 0, y: 100, rotate: 40, size: 44, flip: false},
  {x: 0, y: 48, rotate: 90, size: 34, flip: true},
  {x: 100, y: 58, rotate: -90, size: 36, flip: false},
  {x: 30, y: 0, rotate: 180, size: 30, flip: false},
  {x: 68, y: 100, rotate: 10, size: 32, flip: true},
  {x: 74, y: 0, rotate: 160, size: 28, flip: true},
  {x: 26, y: 100, rotate: -15, size: 30, flip: false},
  {x: 0, y: 78, rotate: 70, size: 26, flip: false},
  {x: 100, y: 22, rotate: -110, size: 26, flip: true}
]);

export interface HorrorOverlayState {
  /** Normalized horror level, 1 through 20. */
  readonly level: number;
  /** 0 to 1 strength of each effect; 0 means the effect is off. */
  readonly vignette: number;
  readonly static: number;
  readonly glitch: number;
  /** 0 to 1 growth applied to every visible splat. */
  readonly blood: number;
  /** How many BLOOD_SLOTS are filled, in order. */
  readonly bloodCount: number;
  /** Average seconds between glitch bursts; 0 when glitches are off. */
  readonly glitchIntervalSeconds: number;
}

/** 0 at `start`, 1 at level 20, clamped. */
function ramp(level: number, start: number): number {
  if (level < start) return 0;
  const span = HORROR_INTRUSION_RANGE_MAX - start;
  return span <= 0 ? 1 : Math.min(1, (level - start + 1) / (span + 1));
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Turn the shared horror dial into numbers the overlay layer can paint. */
export function horrorOverlayState(
  value: unknown,
  toggles: HorrorOverlayToggles = ALL_HORROR_OVERLAY_EFFECTS
): HorrorOverlayState {
  const level = normalizeHorrorIntrusionRange(value);
  const vignette = toggles.vignette ? ramp(level, HORROR_OVERLAY_THRESHOLDS.vignette) : 0;
  const blood = toggles.blood ? ramp(level, HORROR_OVERLAY_THRESHOLDS.blood) : 0;
  const staticStrength = toggles.static ? ramp(level, HORROR_OVERLAY_THRESHOLDS.static) : 0;
  const glitch = toggles.glitch ? ramp(level, HORROR_OVERLAY_THRESHOLDS.glitch) : 0;
  return {
    level,
    vignette: round(vignette),
    blood: round(blood),
    bloodCount: blood > 0 ? Math.max(1, Math.round(blood * BLOOD_SLOTS.length)) : 0,
    static: round(staticStrength),
    glitch: round(glitch),
    // 14s apart when glitches first appear, every 3s or so at level 20
    glitchIntervalSeconds: glitch > 0 ? round(14 - glitch * 11) : 0
  };
}
