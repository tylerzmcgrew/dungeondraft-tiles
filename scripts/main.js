import { MOD, tr } from "./constants.js";
import { BrowserApp, ManagerApp } from "./apps.js";
import { registerDrop } from "./tiles.js";
import { mountBrowser } from "./browser-ui.js";
import { loadLibrary, importRoot } from "./library.js";
import { ensureAsset, ensureAssets, loadPacks } from "./packfiles.js";
import { uploadTo, ensureDir, fileExists } from "./files.js";

Hooks.once("init", () => {
  game.settings.register(MOD, "folder", {
    name: "DDTILES.Settings.Folder.Name",
    hint: "DDTILES.Settings.Folder.Hint",
    scope: "world", config: true, type: String, default: "dungeondraft-packs"
  });
  game.settings.register(MOD, "packFileFolder", {
    name: "DDTILES.Settings.PackFolder.Name",
    hint: "DDTILES.Settings.PackFolder.Hint",
    scope: "world", config: true, type: String, default: "dungeondraft-packfiles"
  });
  game.settings.register(MOD, "pxPerSquare", {
    name: "DDTILES.Settings.Px.Name",
    hint: "DDTILES.Settings.Px.Hint",
    scope: "world", config: true, type: Number, default: 256
  });
  game.settings.register(MOD, "snap", {
    name: "DDTILES.Settings.Snap.Name",
    hint: "DDTILES.Settings.Snap.Hint",
    scope: "client", config: true, type: Boolean, default: false
  });
  game.settings.register(MOD, "packs", { scope: "world", config: false, type: Array, default: [] }); // older per-world list, only read
  game.settings.register(MOD, "hidden", { scope: "world", config: false, type: Array, default: [] });
  game.settings.registerMenu(MOD, "manager", {
    name: "DDTILES.Settings.Manager.Name",
    label: "DDTILES.Manage",
    hint: "DDTILES.Settings.Manager.Hint",
    icon: "fa-solid fa-file-import", type: ManagerMenu, restricted: true
  });
  registerDrop();
});

/** Settings menus must be FormApplication-like classes; this one just opens the manager. */
class ManagerMenu extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = { id: "ddt-menu-opener", window: { title: "DDTILES.Settings.Manager.Name" }, position: { width: 1, height: 1 } };
  async render() { ManagerApp.open(); return this; }
}

Hooks.on("getSceneControlButtons", controls => {
  if (!game.user.isGM) return;
  const tool = {
    name: "ddtBrowser", title: tr("Browser.Title"), icon: "fa-solid fa-cubes", button: true, order: 99,
    visible: true, onChange: () => BrowserApp.open(), onClick: () => BrowserApp.open(),
    toolclip: {
      src: `modules/${MOD}/toolclips/brush.webm`,
      heading: tr("Browser.Title"),
      items: [
        { paragraph: tr("Clip.Intro") },
        { heading: tr("Clip.H1"), content: tr("Clip.C1") },
        { heading: tr("Clip.H2"), content: tr("Clip.C2") },
        { heading: tr("Clip.H3"), content: tr("Clip.C3") },
        { heading: tr("Clip.H4"), content: tr("Clip.C4") },
        { heading: tr("Clip.H5"), content: tr("Clip.C5") },
        { heading: tr("Clip.H6"), content: tr("Clip.C6") },
        { heading: tr("Clip.H7"), content: tr("Clip.C7") }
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
