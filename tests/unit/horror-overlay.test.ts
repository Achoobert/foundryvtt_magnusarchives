import {existsSync, readFileSync} from "node:fs";

import {afterEach, describe, expect, it, vi} from "vitest";

import {currentHorrorOverlayToggles, registerSettings, SETTING_KEYS} from "../../src/config/settings";
import {createHorrorApi} from "../../src/horror/horror-api";
import {
  ALL_HORROR_OVERLAY_EFFECTS,
  BLOOD_SLOTS,
  HORROR_OVERLAY_THRESHOLDS,
  horrorOverlayState
} from "../../src/horror/horror-overlay-state";
import {ThemeRegistry} from "../../src/themes/theme-registry";
import {loadYmlPack} from "../helpers/yml-packs";

const localization = JSON.parse(readFileSync("lang/en.json", "utf8")) as Record<string, string>;
const manifest = JSON.parse(readFileSync("system.json", "utf8")) as {
  packs: Array<{name: string; type: string; ownership?: Record<string, string>}>;
};
const styles = readFileSync("styles/components/_horror-overlay.scss", "utf8");
const main = readFileSync("src/main.ts", "utf8");

describe("Horror overlay state", () => {
  it("shows nothing at level 1", () => {
    expect(horrorOverlayState(1)).toEqual({
      level: 1,
      vignette: 0,
      blood: 0,
      bloodCount: 0,
      static: 0,
      glitch: 0,
      glitchIntervalSeconds: 0
    });
  });

  it("turns each effect on at its threshold and not before", () => {
    for (const [effect, start] of Object.entries(HORROR_OVERLAY_THRESHOLDS)) {
      const key = effect as keyof typeof HORROR_OVERLAY_THRESHOLDS;
      expect(horrorOverlayState(start - 1)[key], `${effect} below ${start}`).toBe(0);
      expect(horrorOverlayState(start)[key], `${effect} at ${start}`).toBeGreaterThan(0);
    }
  });

  it("reaches full strength and every blood slot at level 20", () => {
    const state = horrorOverlayState(20);
    expect(state).toMatchObject({level: 20, vignette: 1, blood: 1, static: 1, glitch: 1});
    expect(state.bloodCount).toBe(BLOOD_SLOTS.length);
    expect(state.glitchIntervalSeconds).toBeGreaterThan(0);
  });

  it("clamps values outside 1-20 instead of breaking", () => {
    expect(horrorOverlayState(99).level).toBe(20);
    expect(horrorOverlayState(-4).level).toBe(1);
    expect(horrorOverlayState("nonsense").level).toBe(1);
  });

  it("never loses strength or splats as horror rises", () => {
    let previous = horrorOverlayState(1);
    for (let level = 2; level <= 20; level += 1) {
      const state = horrorOverlayState(level);
      for (const key of ["vignette", "blood", "bloodCount", "static", "glitch"] as const) {
        expect(state[key], `${key} at ${level}`).toBeGreaterThanOrEqual(previous[key]);
      }
      if (previous.glitch > 0) expect(state.glitchIntervalSeconds).toBeLessThanOrEqual(previous.glitchIntervalSeconds);
      previous = state;
    }
  });

  it("zeroes only the effects the GM switched off", () => {
    const state = horrorOverlayState(20, {...ALL_HORROR_OVERLAY_EFFECTS, blood: false, glitch: false});
    expect(state.blood).toBe(0);
    expect(state.bloodCount).toBe(0);
    expect(state.glitch).toBe(0);
    expect(state.glitchIntervalSeconds).toBe(0);
    expect(state.vignette).toBe(1);
    expect(state.static).toBe(1);
  });

  it("keeps blood slots on the screen edges, corners first", () => {
    for (const slot of BLOOD_SLOTS) {
      expect([slot.x, slot.y].some((value) => value === 0 || value === 100)).toBe(true);
    }
    for (const slot of BLOOD_SLOTS.slice(0, 4)) {
      expect([0, 100]).toContain(slot.x);
      expect([0, 100]).toContain(slot.y);
    }
  });
});

describe("Horror overlay settings", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("registers one GM world toggle per effect, on by default", () => {
    const register = vi.fn();
    vi.stubGlobal("game", {settings: {register}});
    registerSettings(new ThemeRegistry());
    for (const key of [
      SETTING_KEYS.horrorOverlayVignette,
      SETTING_KEYS.horrorOverlayBlood,
      SETTING_KEYS.horrorOverlayStatic,
      SETTING_KEYS.horrorOverlayGlitch
    ]) {
      expect(register).toHaveBeenCalledWith(
        "magnusarchives",
        key,
        expect.objectContaining({scope: "world", config: true, type: Boolean, default: true})
      );
    }
  });

  it("reads toggles and treats unreadable settings as on", () => {
    vi.stubGlobal("game", {
      settings: {get: (_system: string, key: string) => key !== SETTING_KEYS.horrorOverlayStatic}
    });
    expect(currentHorrorOverlayToggles()).toEqual({vignette: true, blood: true, static: false, glitch: true});
    vi.stubGlobal("game", {
      settings: {
        get: () => {
          throw new Error("not registered");
        }
      }
    });
    expect(currentHorrorOverlayToggles()).toEqual(ALL_HORROR_OVERLAY_EFFECTS);
  });

  it("has English text for every toggle and notification", () => {
    for (const effect of ["Vignette", "Blood", "Static", "Glitch"]) {
      expect(localization[`MAGNUSARCHIVES.Horror.Overlay.${effect}.Name`]).toBeTruthy();
      expect(localization[`MAGNUSARCHIVES.Horror.Overlay.${effect}.Hint`]).toBeTruthy();
    }
    for (const key of ["Rises", "Eases", "Ended"])
      expect(localization[`MAGNUSARCHIVES.Horror.Notify.${key}`]).toBeTruthy();
  });
});

describe("Horror API", () => {
  function harness(start: number) {
    let level = start;
    const set = vi.fn(async (next: number) => (level = next));
    const notify = vi.fn();
    return {api: createHorrorApi({get: () => level, set, notify}), set, notify, level: () => level};
  }

  it("steps up and down within 1-20", async () => {
    const {api, level} = harness(19);
    expect(await api.increase()).toBe(20);
    expect(await api.increase(5)).toBe(20);
    expect(level()).toBe(20);
    expect(await api.decrease(3)).toBe(17);
    expect(await api.decrease(40)).toBe(1);
  });

  it("ends horror by returning to level 1", async () => {
    const {api, set, notify} = harness(12);
    expect(await api.end()).toBe(1);
    expect(set).toHaveBeenCalledWith(1);
    expect(notify).toHaveBeenCalledWith(1, 12);
  });

  it("skips the write when nothing changes and ignores bad steps", async () => {
    const {api, set} = harness(20);
    await api.increase();
    expect(set).not.toHaveBeenCalled();
    expect(await api.decrease(Number.NaN)).toBe(19);
    expect(await api.set(7.9)).toBe(7);
    expect(api.level()).toBe(7);
  });
});

describe("Horror overlay wiring", () => {
  it("ships the blood art and builds the layer on ready", () => {
    expect(existsSync("assets/ui/horror-blood.webp")).toBe(true);
    expect(main).toContain("initializeHorrorOverlay()");
  });

  it("keeps the layer click-through and calm under reduced motion", () => {
    expect(styles).toContain("pointer-events: none");
    expect(styles).toContain("prefers-reduced-motion: reduce");
    expect(styles).toContain("[data-calm]");
  });

  it("ships GM-only increase, decrease and end macros", () => {
    const pack = manifest.packs.find((entry) => entry.name === "gm-macros");
    expect(pack).toMatchObject({type: "Macro", ownership: {PLAYER: "NONE", ASSISTANT: "OWNER"}});
    const commands = loadYmlPack("gm-macros").map((document) => String(document.command));
    expect(commands.some((command) => command.includes("horror.increase("))).toBe(true);
    expect(commands.some((command) => command.includes("horror.decrease("))).toBe(true);
    expect(commands.some((command) => command.includes("horror.end("))).toBe(true);
  });
});
