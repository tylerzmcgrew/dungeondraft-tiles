/**
 * Imported packs are found by looking in the import folder of the Foundry data, so every world sees
 * the same packs. Each pack's folder holds an index.json (names, tags, sizes) and its previews.
 * A world can hide packs it does not want (setting "hidden"); the older per-world "packs" list is
 * still read so packs imported with earlier test builds keep working.
 */
import { MOD } from "./constants.js";
import { browseDir } from "./files.js";

const url = path => foundry.utils.getRoute(path.split("/").map(encodeURIComponent).join("/"));
export const importRoot = () => (game.settings.get(MOD, "folder") || "dungeondraft-packs").replace(/^\/+|\/+$/g, "");

export const getHidden = () => [...(game.settings.get(MOD, "hidden") ?? [])];
export const setHidden = list => game.settings.set(MOD, "hidden", [...new Set(list)]);

let cache = null; // Promise<Array<{info, index}>>
/** Forget what was found so the next call looks at the data folder again. */
export const refreshPacks = () => { cache = null; };

async function readIndex(path, stamp = 0) {
  const res = await fetch(url(`${path}/index.json`) + `?v=${stamp}`, { cache: "no-cache" });
  if (!res.ok) throw new Error(res.statusText);
  return res.json();
}

async function scan() {
  const paths = new Map(); // path -> stamp
  for (const dir of await browseDir(importRoot())) paths.set(dir.replace(/\/+$/, ""), 0);
  for (const p of game.settings.get(MOD, "packs") ?? []) if (p.path && !paths.has(p.path)) paths.set(p.path, p.stamp ?? 0);
  const out = [];
  await Promise.all([...paths].map(async ([path, stamp]) => {
    try {
      const index = await readIndex(path, stamp);
      if (!Array.isArray(index.items)) return;
      const slug = path.split("/").pop();
      out.push({
        info: { slug, id: index.id, name: index.name || slug, author: index.author ?? "", fileName: index.fileName ?? "", path, count: index.items.length },
        index
      });
    } catch (e) { /* not a pack folder */ }
  }));
  return out.sort((a, b) => a.info.name.localeCompare(b.info.name));
}

const found = () => (cache ??= scan());

/** Every pack in the data folder, hidden or not. */
export async function discoverPacks() { return (await found()).map(f => ({ ...f.info, hidden: getHidden().includes(f.info.slug) })); }

/** The packs this world uses (not hidden). */
export async function getPackList() { return (await discoverPacks()).filter(p => !p.hidden); }

export async function getPackInfo(slug) { return (await discoverPacks()).find(p => p.slug === slug); }

/** Load every visible pack and add a ready-to-use `src` (data path) to each item. */
export async function loadLibrary() {
  const hidden = getHidden();
  return (await found()).filter(f => !hidden.includes(f.info.slug)).map(({ info, index }) => ({
    ...info,
    items: index.items.map(i => ({
      name: i.n, category: i.c, folders: i.f, tags: i.t, w: i.w, h: i.h, colorable: !!i.k,
      src: `${info.path}/${i.p}`, thumb: i.th ? `${info.path}/thumbs/${i.p}.webp` : null, rel: i.p, orig: i.o,
      url: url(i.th ? `${info.path}/thumbs/${i.p}.webp` : `${info.path}/${i.p}`),
      pack: info.name, packSlug: info.slug
    }))
  }));
}
