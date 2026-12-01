import {currentHorrorIntrusionRange, setHorrorIntrusionRange} from "../config/settings";
import {HORROR_INTRUSION_RANGE_MIN, normalizeHorrorIntrusionRange} from "./horror-mode";

/**
 * Macro-friendly controls for the shared horror dial (GM intrusion range + screen overlay).
 * Every write goes through setHorrorIntrusionRange, which already refuses non-GM users.
 */
export interface HorrorApi {
  level(): number;
  set(level: number): Promise<number>;
  increase(step?: number): Promise<number>;
  decrease(step?: number): Promise<number>;
  end(): Promise<number>;
}

export interface HorrorApiDependencies {
  readonly get: () => number;
  readonly set: (level: number) => Promise<number>;
  readonly notify: (level: number, previous: number) => void;
}

function notifyHorrorChange(level: number, previous: number): void {
  if (level === previous) return;
  const message =
    level <= HORROR_INTRUSION_RANGE_MIN
      ? game.i18n.localize("MAGNUSARCHIVES.Horror.Notify.Ended")
      : game.i18n.format(
          level > previous ? "MAGNUSARCHIVES.Horror.Notify.Rises" : "MAGNUSARCHIVES.Horror.Notify.Eases",
          {
            level
          }
        );
  ui.notifications.info(message);
}

const DEFAULT_DEPENDENCIES: HorrorApiDependencies = {
  get: currentHorrorIntrusionRange,
  set: setHorrorIntrusionRange,
  notify: notifyHorrorChange
};

export function createHorrorApi(deps: HorrorApiDependencies = DEFAULT_DEPENDENCIES): HorrorApi {
  const set = async (level: number): Promise<number> => {
    const previous = deps.get();
    const next = normalizeHorrorIntrusionRange(level);
    if (next !== previous) await deps.set(next);
    deps.notify(next, previous);
    return next;
  };
  const stepOf = (step: unknown): number => {
    const numeric = Math.trunc(Number(step));
    return Number.isFinite(numeric) && numeric > 0 ? numeric : 1;
  };
  return Object.freeze({
    level: () => deps.get(),
    set,
    increase: (step = 1) => set(deps.get() + stepOf(step)),
    decrease: (step = 1) => set(deps.get() - stepOf(step)),
    end: () => set(HORROR_INTRUSION_RANGE_MIN)
  });
}
