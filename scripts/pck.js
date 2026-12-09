/**
 * Reader for Dungeondraft asset packs (.dungeondraft_pack).
 * A pack is a Godot 3 "PCK" archive (magic "GDPC", format version 1). Works in the
 * browser and in Node 18+ with File/Blob objects. No Foundry dependency.
 */
import { tr } from "./constants.js";

/** An error message from the language file inside Foundry; the English one (with {name}s filled in) anywhere else. */
const say = (k, en, data = {}) => (globalThis.game?.i18n?.has?.(`DDTILES.${k}`) ? tr(k, data) : en.replace(/\{(\w+)\}/g, (m, n) => data[n] ?? m));

const td = new TextDecoder();

/** Read a Blob/File range as a Uint8Array. */
async function bytes(blob, start, end) {
  return new Uint8Array(await blob.slice(start, end).arrayBuffer());
}

/**
 * Parse the file table of a pack.
 * @param {Blob} blob
 * @returns {Promise<{version:number, files:Array<{path:string, offset:number, size:number}>}>}
 */
export async function readPackIndex(blob) {
  let head = await bytes(blob, 0, Math.min(blob.size, 1 << 20));
  const magic = td.decode(head.subarray(0, 4));
  if (magic !== "GDPC") throw new Error(say("Pck.NotPack", "This file is not a Dungeondraft asset pack (missing GDPC header)."));
  let dv = new DataView(head.buffer);
  const version = dv.getUint32(4, true);
  if (version !== 1) throw new Error(say("Pck.Version", "Unsupported pack format version {version}. Dungeondraft packs use version 1.", { version }));
  const HEADER = 4 + 4 + 12 + 64; // magic, version, godot x.y.z, 16 reserved ints
  const count = dv.getUint32(HEADER, true);
  if (count > 200000) throw new Error(say("Pck.Corrupt", "The pack header looks corrupt."));

  // Grow the buffer until the whole file table fits.
  const parse = () => {
    const files = [];
    let i = HEADER + 4;
    for (let n = 0; n < count; n++) {
      if (i + 4 > head.length) return null;
      const len = dv.getUint32(i, true); i += 4;
      if (i + len + 32 > head.length) return null;
      const path = td.decode(head.subarray(i, i + len)).replace(/\0+$/, ""); i += len;
      const offset = Number(dv.getBigUint64(i, true)); i += 8;
      const size = Number(dv.getBigUint64(i, true)); i += 8;
      i += 16; // md5
      files.push({ path, offset, size });
    }
    return files;
  };
  let files = parse();
  while (!files) {
    if (head.length >= blob.size) throw new Error(say("Pck.Truncated", "The pack file table is truncated."));
    head = await bytes(blob, 0, Math.min(blob.size, head.length * 4));
    dv = new DataView(head.buffer);
    files = parse();
  }
  return { version, files };
}

/** Read one file out of the pack as a Blob. */
export function readPackFile(blob, entry, type = "") {
  if (typeof blob.readRange === "function") return blob.readRange(entry.offset, entry.offset + entry.size, type); // a file read over the network: a promise of a Blob
  return blob.slice(entry.offset, entry.offset + entry.size, type);
}

const IMAGE_TYPES = { png: "image/png", webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg" };
export const imageType = path => IMAGE_TYPES[path.split(".").pop().toLowerCase()] ?? null;

/** Image width/height from the file header (png, webp, jpeg). Returns null if unknown. */
export function imageSize(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.length > 24 && dv.getUint32(0) === 0x89504e47) return { w: dv.getUint32(16), h: dv.getUint32(20) };
  if (u8.length > 30 && dv.getUint32(0) === 0x52494646 && dv.getUint32(8) === 0x57454250) {
    const fmt = td.decode(u8.subarray(12, 16));
    if (fmt === "VP8X") return { w: 1 + (u8[24] | u8[25] << 8 | u8[26] << 16), h: 1 + (u8[27] | u8[28] << 8 | u8[29] << 16) };
    if (fmt === "VP8L") { const v = dv.getUint32(21, true); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
    if (fmt === "VP8 ") return { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff };
  }
  if (u8[0] === 0xff && u8[1] === 0xd8) {
    let i = 2;
    while (i + 9 < u8.length) {
      if (u8[i] !== 0xff) { i++; continue; }
      const m = u8[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: dv.getUint16(i + 5), w: dv.getUint16(i + 7) };
      i += 2 + dv.getUint16(i + 2);
    }
  }
  return null;
}

/** Make a name safe to use in a Foundry data path. */
export function safeSegment(s) {
  return s.replace(/[\[\]]/g, "").replace(/[^A-Za-z0-9._()\-]+/g, "_").replace(/^_+|_+$/g, "") || "_";
}

/** "Chair_Plastic_01_A.webp" -> "Chair Plastic 01 A" */
export const prettyName = file => file.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim();

/**
 * Read pack.json, the tag file and the list of image files.
 * @returns {Promise<{meta:{id,name,author,version}, tags:Object<string,string[]>, sets:Object, images:Array}>}
 */
export async function readPackContents(blob) {
  const { files } = await readPackIndex(blob);
  const root = files.find(f => /^res:\/\/packs\/[^/]+\/pack\.json$/.test(f.path));
  if (!root) throw new Error("pack.json was not found: this does not look like a Dungeondraft pack.");
  const base = root.path.replace(/pack\.json$/, "");
  let meta = {};
  try { meta = JSON.parse(td.decode(await bytes(blob, root.offset, root.offset + root.size))); } catch (e) { /* keep empty */ }
  meta.id ||= base.split("/").filter(Boolean).pop();
  meta.name ||= meta.id;

  let tags = {}, sets = {};
  const tagFile = files.find(f => f.path.startsWith(base + "data/") && f.path.endsWith(".dungeondraft_tags"));
  if (tagFile) {
    try {
      const j = JSON.parse(td.decode(await bytes(blob, tagFile.offset, tagFile.offset + tagFile.size)));
      tags = j.tags ?? {}; sets = j.sets ?? {};
    } catch (e) { /* ignore */ }
  }
  // path -> tags
  const byPath = new Map();
  for (const [tag, list] of Object.entries(tags)) for (const p of list) {
    const key = p.replace(/^\/+/, "");
    if (!byPath.has(key)) byPath.set(key, []);
    byPath.get(key).push(tag);
  }
  const images = [];
  for (const f of files) {
    if (!f.path.startsWith(base + "textures/")) continue;
    const type = imageType(f.path);
    if (!type) continue;
    const rel = f.path.slice(base.length);           // textures/objects/...
    const parts = rel.split("/");                    // ["textures","objects",...,"file"]
    images.push({
      entry: f, type, rel,
      category: parts[1],
      folders: parts.slice(2, -1),
      file: parts[parts.length - 1],
      tags: byPath.get(rel) ?? []
    });
  }
  return { meta, tags, sets, images };
}
