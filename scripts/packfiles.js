/**
 * The original .dungeondraft_pack files, kept in memory for this session so single objects can be
 * unpacked into the data folder when they are first placed.
 */
import { MOD } from "./constants.js";
import { readPackContents, readPackFile } from "./pck.js";
import { getPackInfo } from "./library.js";
import { uploadTo, fileExists, markExists, browseFiles } from "./files.js";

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

// ---- remembered file handles (so a session needs a click, not a file chooser) ----
const hasPicker = () => typeof window.showOpenFilePicker === "function";
const idb = () => new Promise((res, rej) => { const r = indexedDB.open("ddt-handles", 1); r.onupgradeneeded = () => r.result.createObjectStore("h"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function idbGet(k) { try { const db = await idb(); return await new Promise(res => { const q = db.transaction("h").objectStore("h").get(k); q.onsuccess = () => res(q.result ?? null); q.onerror = () => res(null); }); } catch (e) { return null; } }
async function idbPut(k, v) { try { const db = await idb(); await new Promise(res => { const t = db.transaction("h", "readwrite"); t.objectStore("h").put(v, k); t.oncomplete = res; t.onerror = res; }); } catch (e) { /* not available */ } }

/** Take the saved handle for a pack and, if the browser allows it, read the file. `ask` lets the browser show its permission prompt (needs a click). */
async function fromSavedHandle(info, ask) {
  const h = await idbGet(info.id);
  if (!h) return null;
  try {
    let perm = await h.queryPermission({ mode: "read" });
    if (perm !== "granted" && ask) perm = await h.requestPermission({ mode: "read" });
    if (perm !== "granted") return null;
    return { file: await h.getFile(), handle: h };
  } catch (e) { return null; }
}

// ---- pack files kept in a folder of Foundry's data (a symlink to wherever the packs really are) ----
/** A pack file read from Foundry's server a piece at a time, so a 1 GB pack is never loaded whole. Looks like a Blob to the pack reader. */
class RemoteFile {
  constructor(url, name, size) { this.url = url; this.name = name; this.size = size; }
  slice(a, b) { return { arrayBuffer: () => this.range(a, b) }; }
  async range(a, b) {
    if (b <= a) return new ArrayBuffer(0);
    const r = await fetch(this.url, { headers: { Range: `bytes=${a}-${b - 1}` }, cache: "no-store" });
    if (r.status === 206) return r.arrayBuffer();
    if (!r.ok) throw new Error(`Could not read ${this.name} (${r.status}).`);
    return (await r.arrayBuffer()).slice(a, b); // a server that ignores ranges sent the whole file
  }
  async readRange(a, b, type = "") { return new Blob([await this.range(a, b)], { type }); }
}

// a folder of Foundry's data ("Assets/packs"), or a web address ("https://example.com/packs") for packs kept on a storage service
const packFolder = () => {
  try { const v = String(game.settings.get(MOD, "packFileFolder") ?? "").trim().replace(/\/+$/, ""); return /^https?:\/\//i.test(v) ? v : v.replace(/^\/+/, ""); } catch (e) { return ""; }
};
const isWeb = p => /^https?:\/\//i.test(p);
const enc = seg => { try { return encodeURIComponent(decodeURIComponent(seg)); } catch (e) { return encodeURIComponent(seg); } };
const urlOf = path => (isWeb(path) ? path.split("/").map((seg, i) => (i < 3 ? seg : enc(seg))).join("/") : foundry.utils.getRoute(path.split("/").map(enc).join("/")));

/** Open one file of the pack folder. Reads it in pieces when the server allows, otherwise downloads it. null if it is not there. */
async function openRemote(path) {
  try {
    const url = urlOf(path), r = await fetch(url, { headers: { Range: "bytes=0-0" }, cache: "no-store" });
    const name = path.split("/").pop();
    if (r.status === 206) { const total = Number(/\/(\d+)\s*$/.exec(r.headers.get("Content-Range") ?? "")?.[1]); if (total > 0) return new RemoteFile(url, name, total); }
    if (!r.ok) return null;
    return new File([await (await fetch(url, { cache: "no-store" })).blob()], name);
  } catch (e) { return null; }
}

let folderListing = null;
/** Look for the original file of a pack in the pack folder: by the name it was imported with, then by looking at every file there. */
async function fromDataFolder(info) {
  const dir = packFolder(); if (!dir) return null;
  const tried = new Set();
  const attempt = async path => { tried.add(path); const f = await openRemote(path); if (!f) return false; return !!(await adopt(f, null, [info])); };
  if (info.fileName && await attempt(`${dir}/${info.fileName}`)) return true;
  if (isWeb(dir)) return false; // a web address cannot be listed: only the name the pack was imported with is tried
  folderListing ??= await browseFiles(dir);
  for (const path of folderListing) if (!tried.has(path) && await attempt(path)) return true;
  return false;
}

/** Read a chosen file and, if it is one of the wanted packs, keep it for this session. @returns the info it matched or null */
async function adopt(file, handle, wanted) {
  try {
    const contents = await readPackContents(file);
    const info = wanted.find(i => i.id === contents.meta.id);
    if (!info) return null;
    rememberPack(info.slug, file, contents);
    if (handle) idbPut(info.id, handle);
    return info;
  } catch (e) { ui.notifications.error(`${file.name}: ${e.message}`); return null; }
}

/**
 * Make the original pack files of these packs available for this session, asking once for all of them.
 * @param {object[]} infos pack infos from library.js
 * @returns {Promise<boolean>} true when every pack is loaded
 */
export async function loadPacks(infos) {
  const wanted = infos.filter(i => !sessionPacks.has(i.slug));
  if (!wanted.length) return true;
  const { DialogV2 } = foundry.applications.api;
  const esc = s => foundry.utils.escapeHTML(String(s));
  const left = () => wanted.filter(i => !sessionPacks.has(i.slug));

  // saved files the browser still lets us read without asking
  for (const i of wanted) { const r = await fromSavedHandle(i, false); if (r) await adopt(r.file, r.handle, [i]); }
  if (!left().length) return true;
  for (const i of left()) await fromDataFolder(i); // packs kept in the pack folder of Foundry's data need no questions
  if (!left().length) return true;

  await DialogV2.wait({
    window: { title: "Select the pack files" },
    content: `<p>Dungeondraft Asset Tiles needs the original pack files once per session. Only the objects you place are copied into Foundry.</p>
      <p><small>To never be asked: link the folder that holds your packs into Foundry's Data folder as <code>${esc(packFolder() || "dungeondraft-packfiles")}</code> (see the module's README).</small></p>
      <ul class="ddt-need">${wanted.map(i => `<li data-id="${esc(i.id)}"><span class="ddt-mark"></span> <strong>${esc(i.name)}</strong> <small>${esc(i.fileName || "")}</small></li>`).join("")}</ul>
      <p><button type="button" data-a="saved"><i class="fa-solid fa-clock-rotate-left"></i> Use the files I chose before</button>
      <button type="button" data-a="choose"><i class="fa-solid fa-folder-open"></i> Choose pack files…</button></p>
      <input type="file" class="ddt-fallback" accept=".dungeondraft_pack,.pck" multiple hidden>`,
    buttons: [{ action: "done", label: "Continue", default: true }],
    rejectClose: false,
    render: (event, dialog) => {
      const root = dialog.element;
      const refresh = () => {
        for (const li of root.querySelectorAll(".ddt-need li")) li.querySelector(".ddt-mark").textContent = sessionPacks.has(wanted.find(i => i.id === li.dataset.id)?.slug) ? "✓" : "○";
        if (!left().length) dialog.close();
      };
      const adoptAll = async list => { for (const f of list) await adopt(f.file ?? f, f.handle, left()); refresh(); };
      refresh();
      root.querySelector("[data-a=saved]").addEventListener("click", async () => {
        const got = [];
        for (const i of left()) { const r = await fromSavedHandle(i, true); if (r) got.push(r); }
        if (!got.length) ui.notifications.info("No saved files could be opened. Choose the pack files instead.");
        await adoptAll(got);
      });
      const input = root.querySelector(".ddt-fallback");
      input.addEventListener("change", () => adoptAll([...input.files]));
      root.querySelector("[data-a=choose]").addEventListener("click", async () => {
        if (!hasPicker()) return input.click();
        try {
          const handles = await window.showOpenFilePicker({ multiple: true });
          const list = [];
          for (const h of handles) list.push({ file: await h.getFile(), handle: h });
          await adoptAll(list);
        } catch (e) {
          if (e?.name === "AbortError") return; // the person cancelled
          console.warn("dungeondraft-tiles: file picker failed, using the plain file chooser", e);
          input.click();
        }
      });
    }
  }).catch(() => null);
  if (left().length) ui.notifications.warn(`Still missing the pack file for: ${left().map(i => i.name).join(", ")}.`);
  return !left().length;
}

/** Make sure the pack is available this session. @returns the session entry or null */
export async function loadPackFile(info) {
  if (!sessionPacks.has(info.slug)) await loadPacks([info]);
  return sessionPacks.get(info.slug) ?? null;
}

/** Make sure several assets exist in the data folder, asking for each pack file only once. */
export async function ensureAssets(items) {
  const infos = new Map();
  for (const it of items) {
    if (infos.has(it.pack) || await fileExists(it.src)) continue;
    const info = await getPackInfo(it.pack);
    if (info) infos.set(it.pack, info);
  }
  if (infos.size) await loadPacks([...infos.values()]);
  // a pack whose file was not given is not asked for again, once for every object
  const results = await Promise.all(items.map(async it => (infos.has(it.pack) && !hasPackLoaded(infos.get(it.pack).slug) && !(await fileExists(it.src)) ? false : ensureAsset(it))));
  return results.every(Boolean);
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
      const pack = await loadPackFile(info);
      if (!pack) return false;
      const img = pack.byOrig.get(item.orig);
      if (!img) { ui.notifications.error(`"${item.name}" was not found in the pack file. Is it the same version?`); return false; }
      await uploadTo(item.src, await readPackFile(pack.file, img.entry, img.type), img.type);
      markExists(item.src);
      return true;
    })().finally(() => pending.delete(item.src));
    pending.set(item.src, p);
  }
  return pending.get(item.src);
}

/**
 * Copy the full-size image of every asset of the given packs into the data folder, so the pack files are never asked for again.
 * Asks for the pack files once (all in one window), then copies in the background of the dialog.
 */
export async function unpackPacks(infos, onProgress = () => {}) {
  const { loadLibrary } = await import("./library.js");
  const lib = (await loadLibrary()).filter(p => infos.some(i => i.slug === p.slug));
  const items = lib.flatMap(p => p.items).map(i => ({ src: i.src, pack: i.packSlug, packSlug: i.packSlug, orig: i.orig, name: i.name }));
  const todo = [];
  for (const it of items) if (!(await fileExists(it.src))) todo.push(it);
  if (!todo.length) return { copied: 0, total: items.length, ok: true };
  if (!(await ensureAssetsLoaded(infos.filter(i => todo.some(t => t.packSlug === i.slug))))) return { copied: 0, total: items.length, ok: false };
  let done = 0, ok = true;
  const queue = [...todo];
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const it = queue.shift();
      if (!(await ensureAsset(it))) ok = false;
      onProgress(++done, todo.length, it.name);
    }
  }));
  return { copied: done, total: items.length, ok };
}
const ensureAssetsLoaded = async infos => (await loadPacks(infos), infos.every(i => sessionPacks.has(i.slug)));
