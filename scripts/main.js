import { MOD } from "./constants.js";
import { BrowserApp, ManagerApp } from "./apps.js";
import { registerDrop } from "./tiles.js";
import { mountBrowser } from "./browser-ui.js";
import { loadLibrary, importRoot } from "./library.js";
import { ensureAsset, ensureAssets, loadPacks } from "./packfiles.js";
import { uploadTo, ensureDir, fileExists } from "./files.js";

Hooks.once("init", () => {
  game.settings.register(MOD, "folder", {
    name: "Import folder",
    hint: "Folder in your Foundry data where imported packs are stored. Every world that uses the same folder sees the same imported packs, so keep this the same in each world.",
    scope: "world", config: true, type: String, default: "dungeondraft-packs"
  });
  game.settings.register(MOD, "packFileFolder", {
    name: "Pack file folder",
    hint: "Where the original .dungeondraft_pack files are kept: a folder inside your Foundry data (for example a link to the folder where you keep your packs, or a folder you uploaded them to), or a web address that serves them. When a pack is found there it is opened without asking you to choose it. Leave empty to turn this off.",
    scope: "world", config: true, type: String, default: "dungeondraft-packfiles"
  });
  game.settings.register(MOD, "pxPerSquare", {
    name: "Pixels per grid square in packs",
    hint: "How many pixels of an object image equal one grid square. Dungeondraft uses 256, so a 256 px wide object covers one square on your scene.",
    scope: "world", config: true, type: Number, default: 256
  });
  game.settings.register(MOD, "snap", {
    name: "Snap dropped tiles to the grid",
    hint: "Snap the top-left corner of a placed tile to the grid. Hold Shift while dropping to do the opposite.",
    scope: "client", config: true, type: Boolean, default: false
  });
  game.settings.register(MOD, "packs", { scope: "world", config: false, type: Array, default: [] }); // older per-world list, only read
  game.settings.register(MOD, "hidden", { scope: "world", config: false, type: Array, default: [] });
  game.settings.registerMenu(MOD, "manager", {
    name: "Dungeondraft packs",
    label: "Import / manage packs",
    hint: "Import .dungeondraft_pack files and manage what is available in the browser.",
    icon: "fa-solid fa-file-import", type: ManagerMenu, restricted: true
  });
  registerDrop();
});

/** Settings menus must be FormApplication-like classes; this one just opens the manager. */
class ManagerMenu extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = { id: "ddt-menu-opener", window: { title: "Dungeondraft packs" }, position: { width: 1, height: 1 } };
  async render() { ManagerApp.open(); return this; }
}

Hooks.on("getSceneControlButtons", controls => {
  if (!game.user.isGM) return;
  const tool = {
    name: "ddtBrowser", title: "Dungeondraft Objects", icon: "fa-solid fa-cubes", button: true, order: 99,
    visible: true, onChange: () => BrowserApp.open(), onClick: () => BrowserApp.open(),
    toolclip: {
      src: `modules/${MOD}/toolclips/brush.webm`,
      heading: "Dungeondraft Objects",
      items: [
        { paragraph: "Open the object browser. Search your imported Dungeondraft packs, then click an object to brush it onto the scene, or drag it onto the scene to place one." },
        { heading: "Click an object", content: "Start the brush. A preview follows your cursor." },
        { heading: "Click the scene", content: "Place the tile. Keep clicking to place more." },
        { heading: "Shift + Wheel", content: "Rotate by 15°. R / Shift+R also rotate." },
        { heading: "Ctrl + Wheel", content: "Rotate in small steps of 2.5°." },
        { heading: "Alt + Wheel", content: "Make the tile bigger or smaller." },
        { heading: "H / V", content: "Mirror horizontally or vertically." },
        { heading: "Esc / Middle click", content: "Stop brushing." }
      ]
    }
  };
  const tiles = Array.isArray(controls) ? controls.find(c => c.name === "tiles") : controls.tiles;
  if (!tiles) return;
  if (Array.isArray(tiles.tools)) tiles.tools.push(tool); else tiles.tools.ddtBrowser = tool;
});

Hooks.once("ready", () => {
  game.modules.get(MOD).api = {
    version: 2,
    openBrowser: () => BrowserApp.open(), openManager: () => ManagerApp.open(),
    // used by companion modules such as Dungeondraft Map Builder
    mountBrowser, loadLibrary, importRoot, ensureAsset, ensureAssets, uploadTo, ensureDir, fileExists
  };
});
