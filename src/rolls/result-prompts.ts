import {horrorRangeBand, type HorrorRangeBand} from "../horror/horror-mode";
import type {NaturalEffect, RollResult} from "./roll-types";

export type ResultPromptKind = "intrusion" | "minor" | "major";
export type ResultPromptScene = "task" | "combat";
export type IntrusionDreadTier = "calm" | "uneasy" | "dread" | "nightmare";

export const RESULT_PROMPT_IDEA_COUNT = 3;

/** Localization keys for one helper reminder. Resolved text is produced by the chat presentation layer. */
export interface ResultPromptKeys {
  readonly kind: ResultPromptKind;
  readonly gmOnly: boolean;
  readonly titleKey: string;
  readonly hintKey: string;
  readonly ideaKeys: readonly string[];
}

const DREAD_TIER_BY_BAND: Record<HorrorRangeBand, IntrusionDreadTier> = {
  neutral: "calm",
  low: "uneasy",
  elevated: "uneasy",
  severe: "dread",
  extreme: "dread",
  catastrophic: "nightmare",
  maximum: "nightmare"
};

export function intrusionDreadTier(horrorIntrusionRange: unknown): IntrusionDreadTier {
  return DREAD_TIER_BY_BAND[horrorRangeBand(horrorIntrusionRange)];
}

function ideaKeys(prefix: string): readonly string[] {
  return Array.from({length: RESULT_PROMPT_IDEA_COUNT}, (_, index) => `${prefix}.${index + 1}`);
}

function usable(effect: NaturalEffect): boolean {
  return effect.status === "applied" || effect.status === "available";
}

/**
 * Pick the helper reminder for a resolved roll: GM Intrusion ideas scale with Horror Mode,
 * and minor/major effect ideas differ between combat (damage rolls) and other tasks.
 */
export function resultPromptKeys(result: RollResult): ResultPromptKeys | null {
  const intrusion = result.naturalEffects.find((effect) => effect.kind === "gm-intrusion" && usable(effect));
  if (intrusion) {
    const tier = intrusionDreadTier(
      intrusion.horrorIntrusionRange ?? result.prepared.context.horrorIntrusionRange ?? 1
    );
    const prefix = `MAGNUSARCHIVES.Roll.Prompt.Intrusion.${tier}`;
    return {
      kind: "intrusion",
      gmOnly: true,
      titleKey: "MAGNUSARCHIVES.Roll.Prompt.Intrusion.Title",
      hintKey: `${prefix}.Hint`,
      ideaKeys: ideaKeys(`${prefix}.Idea`)
    };
  }
  const scene: ResultPromptScene = result.prepared.context.purpose === "damage" ? "combat" : "task";
  for (const kind of ["major", "minor"] as const) {
    const effect = result.naturalEffects.find((candidate) => candidate.kind === `${kind}-effect` && usable(candidate));
    if (!effect) continue;
    const label = kind === "major" ? "Major" : "Minor";
    const prefix = `MAGNUSARCHIVES.Roll.Prompt.${label}.${scene}`;
    return {
      kind,
      gmOnly: false,
      titleKey: `MAGNUSARCHIVES.Roll.Prompt.${label}.Title`,
      hintKey: `${prefix}.Hint`,
      ideaKeys: ideaKeys(`${prefix}.Idea`)
    };
  }
  return null;
}
