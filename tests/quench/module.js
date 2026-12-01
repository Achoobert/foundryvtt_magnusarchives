import registerSystemBatch from "./batches/system.js";
import registerActorsBatch from "./batches/actors.js";
import registerItemsBatch from "./batches/items.js";
import registerSheetsBatch from "./batches/sheets.js";
import registerHorrorBatch from "./batches/horror.js";
import registerRollPromptsBatch from "./batches/roll-prompts.js";

const BATCH_REGISTRARS = [
  registerSystemBatch,
  registerActorsBatch,
  registerItemsBatch,
  registerSheetsBatch,
  registerHorrorBatch,
  registerRollPromptsBatch
];

Hooks.on("quenchReady", (quench) => {
  for (const register of BATCH_REGISTRARS) register(quench);
});
