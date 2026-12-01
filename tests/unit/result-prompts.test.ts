import {describe, expect, it} from "vitest";

import {coreNaturalEffects, prepareRoll, resolveRoll} from "../../src/rolls/roll-engine";
import {intrusionDreadTier, resultPromptKeys} from "../../src/rolls/result-prompts";
import type {RollContext, RollResult} from "../../src/rolls/roll-types";
import {CORE_TOTAL_EFFORT_CAP} from "../../src/rules/core/effort-rules";
import {buildPublicRollCardData} from "../../src/services/roll-chat-service";
import {removeGmOnlyContent} from "../../src/chat/chat-card-entrance";
import en from "../../lang/en.json";

function context(overrides: Partial<RollContext> = {}): RollContext {
  return {
    actor: {id: "actor-1", name: "Ada"},
    label: "MAGNUSARCHIVES.Roll.TestRoll",
    pool: "speed",
    difficulty: {mode: "known", value: 3},
    assets: 0,
    paidEffort: 0,
    freeEffort: 0,
    edge: 0,
    poolValue: 10,
    limits: {difficultyCeiling: 10, assetLimit: 2, paidEffortMaximum: 3, totalEffortMaximum: CORE_TOTAL_EFFORT_CAP},
    contributions: [],
    ...overrides
  };
}

function rolled(natural: number, overrides: Partial<RollContext> = {}, horrorRange = 1): RollResult {
  const resolved = resolveRoll(prepareRoll(context(overrides)), natural);
  return {...resolved, naturalEffects: coreNaturalEffects(resolved, horrorRange)};
}

describe("Result prompts", () => {
  it("gives no prompt for an ordinary roll", () => {
    expect(resultPromptKeys(rolled(12))).toBeNull();
  });

  it("gives task minor-effect ideas on a natural 19", () => {
    expect(resultPromptKeys(rolled(19))).toMatchObject({
      kind: "minor",
      gmOnly: false,
      hintKey: "MAGNUSARCHIVES.Roll.Prompt.Minor.task.Hint"
    });
  });

  it("gives combat major-effect ideas on a natural 20 damage roll", () => {
    expect(resultPromptKeys(rolled(20, {purpose: "damage"}))).toMatchObject({
      kind: "major",
      hintKey: "MAGNUSARCHIVES.Roll.Prompt.Major.combat.Hint"
    });
  });

  it("gives no effect ideas when the natural 19 roll failed", () => {
    expect(resultPromptKeys(rolled(19, {difficulty: {mode: "known", value: 10}}))).toBeNull();
  });

  it("gives GM-only calm intrusion ideas on a natural 1 outside Horror Mode", () => {
    expect(resultPromptKeys(rolled(1))).toMatchObject({
      kind: "intrusion",
      gmOnly: true,
      hintKey: "MAGNUSARCHIVES.Roll.Prompt.Intrusion.calm.Hint"
    });
  });

  it("scales intrusion ideas with the Horror Mode range", () => {
    expect(resultPromptKeys(rolled(3, {}, 4))?.hintKey).toBe("MAGNUSARCHIVES.Roll.Prompt.Intrusion.uneasy.Hint");
    expect(resultPromptKeys(rolled(1, {horrorIntrusionRange: 14}, 14))?.hintKey).toBe(
      "MAGNUSARCHIVES.Roll.Prompt.Intrusion.nightmare.Hint"
    );
  });

  it("maps every Horror band to a tier", () => {
    expect([1, 2, 5, 6, 12, 13, 20].map(intrusionDreadTier)).toEqual([
      "calm",
      "uneasy",
      "uneasy",
      "dread",
      "dread",
      "nightmare",
      "nightmare"
    ]);
  });

  it("has an English string for every prompt key", () => {
    const strings = en as Record<string, string>;
    const results = [
      rolled(1),
      rolled(1, {horrorIntrusionRange: 3}),
      rolled(1, {horrorIntrusionRange: 7}),
      rolled(1, {horrorIntrusionRange: 20}),
      rolled(19),
      rolled(19, {purpose: "damage"}),
      rolled(20),
      rolled(20, {purpose: "damage"})
    ];
    for (const result of results) {
      const keys = resultPromptKeys(result)!;
      for (const key of [keys.titleKey, keys.hintKey, ...keys.ideaKeys]) expect(strings[key], key).toBeTypeOf("string");
    }
  });

  it("puts localized prompt text on the public roll card", () => {
    const data = buildPublicRollCardData(rolled(19), "full", (key) => `loc:${key}`);
    expect(data.resultPrompt).toEqual({
      kind: "minor",
      gmOnly: false,
      title: "loc:MAGNUSARCHIVES.Roll.Prompt.Minor.Title",
      hint: "loc:MAGNUSARCHIVES.Roll.Prompt.Minor.task.Hint",
      ideas: [1, 2, 3].map((n) => `loc:MAGNUSARCHIVES.Roll.Prompt.Minor.task.Idea.${n}`)
    });
  });

  it("strips GM-only content for players and keeps it for the GM", () => {
    const build = (): ParentNode => {
      const nodes = [
        {
          removed: false,
          remove(): void {
            this.removed = true;
          }
        }
      ];
      return {querySelectorAll: () => nodes, nodes} as unknown as ParentNode;
    };
    const player = build() as unknown as {nodes: {removed: boolean}[]};
    removeGmOnlyContent(player as unknown as ParentNode, false);
    expect(player.nodes[0]!.removed).toBe(true);
    const gm = build() as unknown as {nodes: {removed: boolean}[]};
    removeGmOnlyContent(gm as unknown as ParentNode, true);
    expect(gm.nodes[0]!.removed).toBe(false);
  });
});
