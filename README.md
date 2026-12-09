# Dungeondraft Asset Tiles

**Version 1.3.1** · Foundry VTT V14

Use the objects from Dungeondraft asset packs (`.dungeondraft_pack`) in Foundry as normal, placeable **Tiles**, with a searchable browser in the style of the Mass Edit preset browser.

## Installation

In Foundry, go to **Add-on Modules → Install Module** and paste this into **Manifest URL**:

```
https://github.com/tylerzmcgrew/dungeondraft-tiles/releases/latest/download/module.json
```

Or download `dungeondraft-tiles.zip` from the [latest release](https://github.com/tylerzmcgrew/dungeondraft-tiles/releases/latest) and unzip it into a folder named `dungeondraft-tiles` inside your Foundry `Data/modules/` folder (the folder name must match, or Foundry will not update it).

Then enable **Dungeondraft Asset Tiles** in your world under **Manage Modules**.

## How to use

1. Enable the module. As the GM, open the **Tiles** scene controls and click the cubes button (**Dungeondraft Objects**).
2. Click the import button (top right of the browser), choose one or more `.dungeondraft_pack` files, tick which kinds of assets to bring in (objects are ticked by default; paths, patterns, terrain, walls and so on are optional) and press **Import**. A search index and a small preview of each image are saved to `dungeondraft-packs/<pack name>/` in your Foundry data. **Copy the full-size images into Foundry now** is ticked by default: the full images are copied too, so the pack file is never needed again (this uses about as much disk space as the pack). Untick it to keep the import small and copy each full image only when you first place it.
3. Search by name, tag or folder, narrow by pack or category, and click tags on the left (several tags narrow the list further).
4. **Click** an object to use it as a brush: a preview follows your cursor on the scene. **Click** the scene to place it (you can keep placing). **Drag** an object onto the scene to place just one.
5. If you unticked the full-size copy, the first time you place an object the module copies its full-size image from the original pack into `dungeondraft-packs/<pack name>/` so players can see it. It asks you to pick the `.dungeondraft_pack` file once per session (or use **Load pack file** in the pack window; the pack you just imported is already remembered). Keep your original pack files, since they are the source for objects you have not placed yet.

### Brush controls

| Input | Effect |
| --- | --- |
| Shift + mouse wheel (or R / Shift+R) | Rotate 15° |
| Ctrl (Cmd) + mouse wheel | Rotate 2.5° |
| Alt + mouse wheel | Make bigger / smaller (5% steps) |
| H / V | Mirror horizontally / vertically |
| Click | Place the tile |
| Esc or middle click | Stop brushing |

The current size and rotation are shown at the bottom of the screen. They are saved on the tile when you place it.

Objects are scaled so that 256 px of the image equals one grid square, which is how Dungeondraft sizes them. Change this in the module settings if a pack uses a different scale. The size menu in the browser (×0.25 to ×3) scales what you place.

Objects marked with a palette icon are Dungeondraft "colorable" objects. The color picker in the browser header tints them when you place them.

## Settings

| Setting | Description | Default |
| --- | --- | --- |
| Import folder | Where imported images are stored in your data folder. | `dungeondraft-packs` |
| Pack file folder | Where the original `.dungeondraft_pack` files are found without asking you (see below). Empty turns it off. | `dungeondraft-packfiles` |
| Pixels per grid square in packs | Image pixels that equal one grid square. | 256 |
| Snap dropped tiles to the grid | Snap the tile's top-left corner to the grid. Hold Shift to do the opposite. | Off |
| Import / manage packs | Opens the import window; you can also remove packs here. | |

## Not being asked for the pack files

The module needs a pack's original file the first time you place one of its objects. A browser cannot read your disk by itself, so by default it asks you to choose the file once per session. To skip that, let Foundry serve the files. Set **Pack file folder** to one of these:

- **A folder in your Foundry data.** Keep your packs wherever you like and make a link to that folder inside Foundry's Data folder, named like the setting. The packs are not copied, so this uses no extra disk space.
  - Linux and macOS: `ln -s "/path/to/your/packs" "/path/to/FoundryVTT/Data/dungeondraft-packfiles"`
  - Windows (command prompt as administrator): `mklink /D "C:\path\to\FoundryVTT\Data\dungeondraft-packfiles" "D:\your\packs"`
  - On a hosted Foundry you cannot make links: upload the pack files into a folder of your data instead (if the host allows that file type) and put that folder in the setting.
  - You can use any folder name; change the setting to match (for example `Assets/packs`).
- **A web address** (starting with `http`) of a folder that serves your pack files, with the right cross-origin settings.

The pack is found by the file name it was imported with, or by looking at the files in the folder. Packs found this way are read in small pieces, so even a very large pack is not loaded whole. A pack that is not found still asks you to choose it as before.

## Notes and limits

- **GM only.** Only the GM can open the browser and place objects. Players see the tiles like any others.
- **Original pack files may be needed.** If a pack was imported without copying the full-size images (or with a version before 1.2.0), the first time you place one of its objects the module needs the original `.dungeondraft_pack` file and copies that one image into Foundry. **Copy all images into Foundry** in the pack window does the whole pack at once. Until then, keep your pack files.
- **Only images and tags are converted.** Dungeondraft shadows, layers, and wall or portal behavior are not. Paths, patterns, terrain, walls and so on can be imported but become ordinary image tiles.
- **Previews are low-resolution** while you brush. The placed tile uses the full image.
- **Packs are shared by every world.** They live in the import folder in your Foundry data, so a pack you import once shows up in all your worlds (keep the "Import folder" setting the same in each). The Packs window can hide a pack in one world without affecting the others.
- **Hiding a pack** only hides it from the browser; the files stay in your data folder. Delete the folder yourself to free the space. Do not delete files that placed tiles use.
- **Self-hosted Foundry.** Tested on a self-hosted Foundry V14. The module uploads files into the data folder with Foundry's file API, which may behave differently on hosted services such as The Forge.
- Packs are only read in your browser. Nothing is sent anywhere except your own Foundry data folder.

## Asset licenses

This module does **not** include any assets. It only reads asset packs that you already have. Each pack has its own license, set by its author, and you are responsible for following it.

- Many packs, especially paid ones, forbid redistributing the images. Copying them into Foundry's data folder and then sharing that folder, your world, or a backup publicly can break those terms.
- Using them in a private game with your own players is usually what the license allows, but check the license that came with your pack.

This module is an independent project and is not affiliated with or endorsed by Dungeondraft, its developers, or any asset pack author.

## Screenshots

The object browser, showing the free "Map Builder Basics" pack (made from the Dungeondraft Map Builder's own art; build it with `tools/make_basics_pack.py`):

![The object browser](docs/objects.png)

Filtered by the Stairs tag, and the Patterns category:

<p><img src="docs/stairs.png" alt="Stairs tag" width="49%"> <img src="docs/patterns.png" alt="Floor patterns" width="49%"></p>

## Translations

All the module's text is in [`lang/en.json`](lang/en.json). To translate it, copy that file (for example to `lang/de.json`), translate the text on the right of each line (keep the words in `{braces}` and any `<code>` tags as they are), and open a pull request or an issue with the file.

## Support

Open an issue at <https://github.com/tylerzmcgrew/dungeondraft-tiles/issues> with your Foundry version, active modules and any console (F12) errors.

## Changelog

What changed in each version: [CHANGELOG.md](CHANGELOG.md).

## AI assistance

This module was written with AI assistance (Claude, by Anthropic). The author describes what it should do, tests it in Foundry and maintains it.

## License

MIT. See [LICENSE](LICENSE).

Created by [Tyler McGrew](https://github.com/tylerzmcgrew).
