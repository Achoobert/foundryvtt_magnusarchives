import {requireSystemActive} from "../helpers.js";

const TEMPLATE = "systems/magnusarchives/templates/chat/roll-card.hbs";
const PREFIX = "MAGNUSARCHIVES.Roll.Prompt";

function promptKeys() {
  const keys = [`${PREFIX}.Intrusion.Title`, `${PREFIX}.Minor.Title`, `${PREFIX}.Major.Title`];
  const groups = [
    ...["calm", "uneasy", "dread", "nightmare"].map((tier) => `${PREFIX}.Intrusion.${tier}`),
    ...["Minor", "Major"].flatMap((size) => ["task", "combat"].map((scene) => `${PREFIX}.${size}.${scene}`))
  ];
  for (const group of groups) keys.push(`${group}.Hint`, `${group}.Idea.1`, `${group}.Idea.2`, `${group}.Idea.3`);
  return keys;
}

function cardData(resultPrompt) {
  return {
    actorName: "Quench",
    rollLabel: "Test",
    hasExceptionalResult: true,
    gmIntrusion: resultPrompt.kind === "intrusion",
    resultPrompt
  };
}

export default function register(quench) {
  quench.registerBatch(
    "magnusarchives.rollPrompts",
    (context) => {
      const {describe, it, assert, before, after} = context;
      const messages = [];

      describe("roll result prompts", () => {
        before(() => requireSystemActive());

        after(async () => {
          for (const message of messages) await message.delete().catch(() => undefined);
        });

        it("has a localized string for every prompt key", () => {
          const missing = promptKeys().filter((key) => !game.i18n.has(key, false));
          assert.deepEqual(missing, []);
        });

        it("renders the hint and ideas on the roll card", async () => {
          const html = await foundry.applications.handlebars.renderTemplate(
            TEMPLATE,
            cardData({kind: "minor", gmOnly: false, title: "Minor ideas", hint: "A hint", ideas: ["a", "b", "c"]})
          );
          const root = document.createElement("div");
          root.innerHTML = html;
          const prompt = root.querySelector(".roll-card-prompt.roll-card-prompt-minor");
          assert.exists(prompt);
          assert.isFalse(prompt.hasAttribute("data-magnusarchives-gm-only"));
          assert.equal(prompt.querySelector("summary").textContent.trim(), "Minor ideas");
          assert.equal(prompt.querySelector(".roll-card-prompt-hint").textContent.trim(), "A hint");
          assert.equal(prompt.querySelectorAll(".roll-card-prompt-ideas li").length, 3);
        });

        it("keeps GM-only intrusion ideas in the chat log for the GM", async function () {
          if (!game.user.isGM) this.skip();
          const content = await foundry.applications.handlebars.renderTemplate(
            TEMPLATE,
            cardData({kind: "intrusion", gmOnly: true, title: "Intrusion ideas", hint: "h", ideas: ["x"]})
          );
          const message = await ChatMessage.create({content, whisper: [game.user.id]});
          messages.push(message);
          const rendered = await message.renderHTML();
          Hooks.callAll("renderChatMessageHTML", message, rendered, {});
          assert.exists(rendered.querySelector(".roll-card-prompt-intrusion[data-magnusarchives-gm-only]"));
        });
      });
    },
    {displayName: "Magnus Archives: Roll Prompts"}
  );
}
