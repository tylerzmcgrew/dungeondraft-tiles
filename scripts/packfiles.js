/**
 * The original .dungeondraft_pack files, kept in memory for this session so single objects can be
 * unpacked into the data folder when they are first placed.
 */
import { MOD } from "./constants.js";
import { readPackContents, readPackFile } from "./pck.js";
import { getPackInfo } from "./library.js";
import { uploadTo, fileExists, markExists } from "./files.js";

const sessionPacks = new Map(); // slug -> { file, byOrig: Map<originalPath, image> }
const pending = new Map();      // src -> Promise<boolean>

export const hasPackLoaded = slug => sessionPacks.has(slug);

export function rememberPack(slug, file, contents) {
  sessionPacks.set(slug, { file, contents, byOrig: new Map(contents.images.map(i => [i.rel, i])) });
}

/** What inspectPack() returned for a pack whose file is loaded this session, or null. */
export function loadedContents(slug) {
  const s = sessionPacks.get(slug);
  if (!s?.contents) return null;
  const counts = {};
  for (const i of s.contents.images) counts[i.category] = (counts[i.category] ?? 0) + 1;
  return { file: s.file, ...s.contents, counts, fromLoaded: true };
}

/** Ask for the pack file. Resolves to a File or null. */
async function askForFile(info, what) {
  const { DialogV2 } = foundry.applications.api;
  const esc = s => foundry.utils.escapeHTML(String(s));
  return DialogV2.prompt({
    window: { title: "Select the pack file" },
    content: `<p>${what ? `To place <strong>${esc(what)}</strong>, ` : ""}Dungeondraft Asset Tiles needs the original pack file <code>${esc(info.fileName || info.name)}</code> once per session. Only the objects you place are copied into Foundry.</p>
      <input type="file" name="pack" accept=".dungeondraft_pack,.pck">`,
    ok: { label: "Use this file", callback: (ev, btn, dialog) => (dialog.element ?? btn.form).querySelector("input[type=file]")?.files?.[0] ?? null },
    rejectClose: false
  }).catch(() => null);
}

/** Make sure the pack is available this session. @returns the session entry or null */
export async function loadPackFile(info, what) {
  if (sessionPacks.has(info.slug)) return sessionPacks.get(info.slug);
  const file = await askForFile(info, what);
  if (!file) return null;
  try {
    const contents = await readPackContents(file);
    if (contents.meta.id !== info.id) throw new Error(`That file is "${contents.meta.name}", not "${info.name}".`);
    rememberPack(info.slug, file, contents);
    return sessionPacks.get(info.slug);
  } catch (e) {
    ui.notifications.error(e.message);
    return null;
  }
}

/**
 * Make sure the full-size image of an asset exists in the data folder, unpacking it from the pack if needed.
 * @param {{src:string, pack:string, orig:string, name?:string}} item
 * @returns {Promise<boolean>} false if it could not be provided
 */
export function ensureAsset(item) {
  if (!pending.has(item.src)) {
    const p = (async () => {
      if (await fileExists(item.src)) return true;
      const info = await getPackInfo(item.pack);
      if (!info) { ui.notifications.error("That pack is no longer imported."); return false; }
      const pack = await loadPackFile(info, item.name);
      if (!pack) return false;
      const img = pack.byOrig.get(item.orig);
      if (!img) { ui.notifications.error(`"${item.name}" was not found in the pack file. Is it the same version?`); return false; }
      await uploadTo(item.src, readPackFile(pack.file, img.entry, img.type), img.type);
      markExists(item.src);
      return true;
    })().finally(() => pending.delete(item.src));
    pending.set(item.src, p);
  }
  return pending.get(item.src);
}
