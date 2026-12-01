import {SYSTEM_ID, requireSystemActive} from "../helpers.js";

const LAYER_ID = "magnusarchives-horror-layer";

/** Setting changes fan out through a hook; give the layer a frame to catch up. */
async function settle() {
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 50)));
}

export default function register(quench) {
  quench.registerBatch(
    "magnusarchives.horror",
    (context) => {
      const {describe, it, assert, before, after} = context;
      let originalLevel = 1;

      describe("horror overlay layer", () => {
        before(() => {
          requireSystemActive();
          originalLevel = game.magnusarchives.horror.level();
        });

        after(async () => {
          if (game.user.isGM) await game.magnusarchives.horror.set(originalLevel);
        });

        it("sits between the map canvas and Foundry's UI", () => {
          const layer = document.getElementById(LAYER_ID);
          assert.exists(layer, "layer should be mounted on ready");
          const board = document.getElementById("board");
          const ui = document.getElementById("interface");
          if (board) assert.strictEqual(board.nextElementSibling, layer, "layer should follow canvas#board");
          if (ui) {
            assert.isTrue(
              Boolean(layer.compareDocumentPosition(ui) & Node.DOCUMENT_POSITION_FOLLOWING),
              "#interface should paint after the layer"
            );
          }
          const style = getComputedStyle(layer);
          assert.equal(style.pointerEvents, "none");
          assert.equal(style.position, "fixed");
        });

        it("fills in blood, static and glitch at level 20", async function () {
          if (!game.user.isGM) this.skip();
          for (const key of [
            "horrorOverlayVignette",
            "horrorOverlayBlood",
            "horrorOverlayStatic",
            "horrorOverlayGlitch"
          ]) {
            await game.settings.set(SYSTEM_ID, key, true);
          }
          await game.magnusarchives.horror.set(20);
          await settle();
          const layer = document.getElementById(LAYER_ID);
          assert.equal(layer.dataset.horrorLevel, "20");
          for (const flag of ["data-vignette", "data-blood", "data-static", "data-glitch"]) {
            assert.isTrue(layer.hasAttribute(flag), `${flag} should be set`);
          }
          assert.equal(layer.querySelectorAll(".horror-blood-splat").length, 12);
          assert.exists(layer.querySelector("canvas.horror-static"));
        });

        it("drops an effect when the GM switches it off", async function () {
          if (!game.user.isGM) this.skip();
          await game.settings.set(SYSTEM_ID, "horrorOverlayBlood", false);
          await settle();
          const layer = document.getElementById(LAYER_ID);
          assert.isFalse(layer.hasAttribute("data-blood"));
          assert.equal(layer.querySelectorAll(".horror-blood-splat").length, 0);
          assert.isTrue(layer.hasAttribute("data-static"), "other effects stay on");
          await game.settings.set(SYSTEM_ID, "horrorOverlayBlood", true);
        });

        it("clears everything when horror ends", async function () {
          if (!game.user.isGM) this.skip();
          await game.magnusarchives.horror.set(20);
          await game.magnusarchives.horror.end();
          await settle();
          const layer = document.getElementById(LAYER_ID);
          assert.equal(game.magnusarchives.horror.level(), 1);
          assert.equal(layer.dataset.horrorLevel, "1");
          for (const flag of ["data-vignette", "data-blood", "data-static", "data-glitch"]) {
            assert.isFalse(layer.hasAttribute(flag), `${flag} should be cleared`);
          }
          assert.equal(layer.querySelectorAll(".horror-blood-splat").length, 0);
        });
      });

      describe("GM macros compendium", () => {
        it("ships increase, decrease and end macros", async () => {
          const pack = game.packs.get(`${SYSTEM_ID}.gm-macros`);
          assert.exists(pack, "gm-macros pack should be registered");
          const index = await pack.getIndex();
          assert.includeMembers(
            index.map((entry) => entry.name),
            ["Increase Horror", "Decrease Horror", "End Horror"]
          );
        });

        it("the Increase Horror macro raises the level by one", async function () {
          if (!game.user.isGM) this.skip();
          await game.magnusarchives.horror.set(5);
          const pack = game.packs.get(`${SYSTEM_ID}.gm-macros`);
          const entry = (await pack.getIndex()).find((item) => item.name === "Increase Horror");
          const macro = await pack.getDocument(entry._id);
          await macro.execute();
          assert.equal(game.magnusarchives.horror.level(), 6);
        });
      });
    },
    {displayName: "Horror Mode overlay"}
  );
}
