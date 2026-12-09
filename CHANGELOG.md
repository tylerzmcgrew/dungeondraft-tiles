# Changelog

## Unreleased
- All the text is now in a language file (`lang/en.json`), so the module can be translated. Nothing looks different in English.

## 1.3.0
- New setting **Pack file folder** (default `dungeondraft-packfiles`). When a pack's original file is in that folder of your Foundry data (or at that web address), the module opens it by itself and no longer asks you to choose it each session. A link from that name to wherever you keep your packs means no copy and no extra disk space. Large packs are read in small pieces. If the file is not found, the "Select the pack files" window appears as before. See the README for setup on Linux, macOS and Windows.
- Fixed: when no pack file was chosen, the window could come up again for every object that needed the pack. After a pack is declined, objects from it now fail quietly together.
- The README and the import window now say that full-size images are copied at import by default (since 1.2.0), instead of only previews.

## 1.2.1
- Fixed placed tiles landing half their size up and to the left of the cursor on Foundry v14. Tiles are now created with an explicit centre anchor and the centre position.

## 1.2.0
- New: **Copy the full-size images into Foundry** when importing a pack (on by default), and a **Copy all images into Foundry** button for packs imported earlier. After that the pack file is never asked for again. This uses more disk space (about the size of the pack).

## 1.1.6

- If the browser's file picker fails, the plain file chooser is used instead. Before, "Choose pack files…" could do nothing.
- Closing the pack window with packs still missing now says which ones.

## 1.1.5

- Pack files are asked for once, in one window that lists every pack you need, instead of one prompt per pack. You can choose several files at once.
- The files you choose are remembered by the browser, so next session "Use the files I chose before" loads them with one click and no file chooser (the browser may show an Allow prompt).
- The pack window has a **Load all pack files** button.

## 1.1.4

- Importing a pack again skips images that are already imported, so re-importing (or ticking Select all) only does the new work.

## 1.1.3

- The pack window has **Select all** and **Import all** buttons at the bottom when packs are waiting to be imported. Import all imports every listed pack with the kinds that are ticked, one after the other.

## 1.1.2

- New "Add floors & more" button on a pack whose file is already loaded: import patterns, terrain, walls and other kinds without choosing the file again.
- The pack window now says "Reading…" while it opens a large pack file.

## 1.1.1

- Importing a pack again with different categories ticked (for example Patterns and Walls after importing only Objects) now adds to the pack. Before, it replaced the pack's index, so the earlier objects disappeared from the browser.

## 1.1.0

- Adds a small public API (`game.modules.get("dungeondraft-tiles").api`) so companion modules, such as Dungeondraft Map Builder, can reuse the browser and on-demand unpacking. Nothing changes for normal use.

## 1.0.1

- Imported packs are now shared by every world. The module finds them by looking in the import folder, so a pack imported in one world shows up in your other worlds without importing again. Before, the list was kept per world.
- The pack window's trash button now hides a pack in the current world only, and a "Hidden in this world" list lets you show it again. Other worlds are not affected.
- Packs imported with 1.0.0 keep working; they are found automatically.

## 1.0.0

First release. Requires Foundry V14.

- Import Dungeondraft asset packs (`.dungeondraft_pack`). Only a small preview of each image and a search index are saved; the full-size image is copied from the original pack the first time you place that object.
- Searchable object browser (name, tag, folder, pack, category) in the Tiles scene controls.
- Brush: click an object, then click the scene to place it, repeatedly.
  - Shift + mouse wheel rotates 15°, Ctrl (Cmd) + wheel rotates 2.5°, Alt + wheel resizes. R rotates, H and V mirror, Esc or middle click stops.
- Drag an object onto the scene to place one.
- Tool tip on the button showing the brush controls.
- Tint color for Dungeondraft "colorable" objects.
- Settings for the import folder, pixels per grid square, and grid snapping.
