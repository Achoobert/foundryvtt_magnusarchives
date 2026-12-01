import {SYSTEM_UI_ASSETS} from "../config/system-assets";
import {resolveFoundryAssetUrl} from "../themes/character-appearance";
import {currentHorrorIntrusionRange, currentHorrorOverlayToggles} from "../config/settings";
import {BLOOD_SLOTS, horrorOverlayState, type HorrorOverlayState} from "./horror-overlay-state";

export const HORROR_LAYER_ID = "magnusarchives-horror-layer";

// Static is drawn small and stretched by CSS so the loop stays cheap (same trick as the
// blades68 pause bar).
const STATIC_WIDTH = 256;
const STATIC_HEIGHT = 144;
const STATIC_FPS = 24;
const STATIC_FPS_CALM = 6;

/**
 * Full-screen horror effects that sit on top of the map but under Foundry's UI.
 *
 * canvas#board is absolutely positioned at z-index 0 and #interface is a plain relative box,
 * so a z-index 0 layer placed between them in the DOM paints after the map and before the UI.
 * The layer never takes pointer events.
 */
export class HorrorOverlay {
  readonly root: HTMLElement;
  #blood: HTMLElement;
  #static: HTMLCanvasElement;
  #state: HorrorOverlayState | null = null;
  #staticFrame: number | null = null;
  #glitchTimer: ReturnType<typeof setTimeout> | null = null;
  #glitchEndTimer: ReturnType<typeof setTimeout> | null = null;
  readonly #bloodSrc: string;

  constructor(doc: Document = document, bloodSrc: string = resolveFoundryAssetUrl(SYSTEM_UI_ASSETS.horrorBlood)) {
    this.#bloodSrc = bloodSrc;
    const root = doc.createElement("div");
    root.id = HORROR_LAYER_ID;
    root.className = "magnusarchives-horror-layer";
    root.setAttribute("aria-hidden", "true");

    const vignette = doc.createElement("div");
    vignette.className = "horror-vignette";

    this.#blood = doc.createElement("div");
    this.#blood.className = "horror-blood";

    this.#static = doc.createElement("canvas");
    this.#static.className = "horror-static";
    this.#static.width = STATIC_WIDTH;
    this.#static.height = STATIC_HEIGHT;

    const scanlines = doc.createElement("div");
    scanlines.className = "horror-scanlines";

    const glitch = doc.createElement("div");
    glitch.className = "horror-glitch";

    root.append(vignette, this.#blood, this.#static, scanlines, glitch);
    this.root = root;
  }

  /** Put the layer right after the map canvas; fall back to the top of <body>. */
  mount(doc: Document = document): void {
    if (this.root.isConnected) return;
    doc.getElementById(HORROR_LAYER_ID)?.remove();
    const board = doc.getElementById("board");
    if (board) board.after(this.root);
    else doc.body.prepend(this.root);
  }

  get state(): HorrorOverlayState | null {
    return this.#state;
  }

  apply(state: HorrorOverlayState): void {
    this.#state = state;
    const root = this.root;
    root.dataset.horrorLevel = String(state.level);
    root.toggleAttribute("data-vignette", state.vignette > 0);
    root.toggleAttribute("data-blood", state.bloodCount > 0);
    root.toggleAttribute("data-static", state.static > 0);
    root.toggleAttribute("data-glitch", state.glitch > 0);
    // CSS can read the OS media query but not Foundry's Photosensitivity Mode, so hand it over
    root.toggleAttribute("data-calm", prefersReducedMotion());
    root.style.setProperty("--horror-vignette", String(state.vignette));
    root.style.setProperty("--horror-blood", String(state.blood));
    root.style.setProperty("--horror-static", String(state.static));
    root.style.setProperty("--horror-glitch", String(state.glitch));
    this.#syncBlood(state.bloodCount);
    if (state.static > 0) this.#startStatic();
    else this.#stopStatic();
    if (state.glitch > 0) this.#scheduleGlitch();
    else this.#stopGlitch();
  }

  destroy(): void {
    this.#stopStatic();
    this.#stopGlitch();
    this.root.remove();
  }

  #syncBlood(count: number): void {
    const splats = this.#blood.children;
    while (splats.length > count) splats[splats.length - 1]?.remove();
    for (let index = splats.length; index < count; index += 1) {
      const slot = BLOOD_SLOTS[index];
      if (!slot) break;
      const img = this.#blood.ownerDocument.createElement("img");
      img.className = "horror-blood-splat";
      img.src = this.#bloodSrc;
      img.alt = "";
      img.decoding = "async";
      img.draggable = false;
      img.dataset.slot = String(index);
      img.style.setProperty("--slot-x", `${slot.x}%`);
      img.style.setProperty("--slot-y", `${slot.y}%`);
      img.style.setProperty("--slot-rotate", `${slot.rotate}deg`);
      img.style.setProperty("--slot-size", `${slot.size}vmin`);
      img.style.setProperty("--slot-flip", slot.flip ? "-1" : "1");
      this.#blood.append(img);
    }
  }

  #startStatic(): void {
    if (this.#staticFrame !== null) return;
    const view = this.root.ownerDocument.defaultView;
    if (!view?.requestAnimationFrame) return;
    const context = this.#static.getContext("2d");
    if (!context) return;
    const interval = 1000 / (prefersReducedMotion() ? STATIC_FPS_CALM : STATIC_FPS);
    const frame = context.createImageData(STATIC_WIDTH, STATIC_HEIGHT);
    const pixels = frame.data;
    let last = 0;

    const loop = (now: number): void => {
      if (!this.root.isConnected) {
        this.#staticFrame = null;
        return;
      }
      if (now - last >= interval) {
        last = now;
        for (let i = 0; i < pixels.length; i += 4) {
          const value = Math.random() * 255;
          pixels[i] = value;
          pixels[i + 1] = value;
          pixels[i + 2] = value;
          pixels[i + 3] = 255;
        }
        context.putImageData(frame, 0, 0);
      }
      this.#staticFrame = view.requestAnimationFrame(loop);
    };
    this.#staticFrame = view.requestAnimationFrame(loop);
  }

  #stopStatic(): void {
    if (this.#staticFrame === null) return;
    this.root.ownerDocument.defaultView?.cancelAnimationFrame(this.#staticFrame);
    this.#staticFrame = null;
  }

  /** Random short tracking tears; the CSS animation runs while data-glitching is set. */
  #scheduleGlitch(): void {
    if (this.#glitchTimer !== null) return;
    if (prefersReducedMotion()) return;
    const next = (): void => {
      const interval = this.#state?.glitchIntervalSeconds ?? 0;
      if (interval <= 0) {
        this.#glitchTimer = null;
        return;
      }
      // jitter each wait between half and one and a half of the average
      const wait = interval * (0.5 + Math.random()) * 1000;
      this.#glitchTimer = setTimeout(() => {
        this.root.setAttribute("data-glitching", "");
        this.#glitchEndTimer = setTimeout(
          () => {
            this.root.removeAttribute("data-glitching");
            this.#glitchEndTimer = null;
          },
          180 + Math.random() * 320
        );
        next();
      }, wait);
    };
    next();
  }

  #stopGlitch(): void {
    if (this.#glitchTimer !== null) clearTimeout(this.#glitchTimer);
    if (this.#glitchEndTimer !== null) clearTimeout(this.#glitchEndTimer);
    this.#glitchTimer = null;
    this.#glitchEndTimer = null;
    this.root.removeAttribute("data-glitching");
  }
}

/** Foundry's Photosensitivity Mode and the OS reduced-motion flag both calm the flicker. */
function prefersReducedMotion(): boolean {
  try {
    if (game.settings.get("core", "photosensitiveMode")) return true;
  } catch {
    // core setting not available (tests, very early boot)
  }
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

let overlay: HorrorOverlay | null = null;
let hooksRegistered = false;

export function refreshHorrorOverlay(): void {
  overlay?.apply(horrorOverlayState(currentHorrorIntrusionRange(), currentHorrorOverlayToggles()));
}

/** Build the layer once the page is ready and keep it in step with the shared horror dial. */
export function initializeHorrorOverlay(): HorrorOverlay {
  overlay?.destroy();
  overlay = new HorrorOverlay();
  overlay.mount();
  refreshHorrorOverlay();
  if (!hooksRegistered) {
    hooksRegistered = true;
    Hooks.on("magnusarchivesHorrorIntrusionRangeChanged", refreshHorrorOverlay);
    Hooks.on("magnusarchivesHorrorOverlaySettingsChanged", refreshHorrorOverlay);
  }
  return overlay;
}

export function currentHorrorOverlay(): HorrorOverlay | null {
  return overlay;
}
