/** Installed packs: the list lives in a world setting, each pack's index.json lives next to its images. */
import { MOD } from "./constants.js";

export const getPackList = () => foundry.utils.deepClone(game.settings.get(MOD, "packs") ?? []);
export const setPackList = list => game.settings.set(MOD, "packs", list);

const url = path => foundry.utils.getRoute(path.split("/").map(encodeURIComponent).join("/"));

/** Load every installed pack's index and add a ready-to-use `src` (data path) to each item. */
export async function loadLibrary() {
  const out = [];
  for (const info of getPackList()) {
    try {
      const res = await fetch(url(`${info.path}/index.json`) + `?v=${info.stamp ?? 0}`);
      if (!res.ok) throw new Error(res.statusText);
      const idx = await res.json();
      const items = idx.items.map(i => ({
        name: i.n, category: i.c, folders: i.f, tags: i.t, w: i.w, h: i.h, colorable: !!i.k,
        src: `${info.path}/${i.p}`, thumb: i.th ? `${info.path}/thumbs/${i.p}.webp` : null, rel: i.p, orig: i.o,
        url: url(i.th ? `${info.path}/thumbs/${i.p}.webp` : `${info.path}/${i.p}`),
        pack: info.name, packSlug: info.slug
      }));
      out.push({ ...info, items });
    } catch (e) {
      console.warn(`${MOD} | could not load pack ${info.name}`, e);
      ui.notifications.warn(`Dungeondraft Asset Tiles: could not read the index of "${info.name}". Re-import the pack.`);
    }
  }
  return out;
}
