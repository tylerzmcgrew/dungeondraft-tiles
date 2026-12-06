/** Small wrappers around Foundry's file API. */
const FP = () => foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
const made = new Set();

export async function ensureDir(path) {
  let cur = "";
  for (const p of path.split("/").filter(Boolean)) {
    cur = cur ? `${cur}/${p}` : p;
    if (made.has(cur)) continue;
    try { await FP().createDirectory("data", cur, {}); } catch (e) { /* already exists */ }
    made.add(cur);
  }
}

/** Upload a Blob as <dir>/<name>. */
export async function uploadFile(dir, name, blob, type) {
  await ensureDir(dir);
  await FP().upload("data", dir, new File([blob], name, { type: type || blob.type }), {}, { notify: false });
}

/** Upload a file given its full data path ("a/b/c.webp"). */
export function uploadTo(path, blob, type) {
  const i = path.lastIndexOf("/");
  return uploadFile(path.slice(0, i), path.slice(i + 1), blob, type);
}

/** Sub-folders of a data folder (full paths). Empty if the folder does not exist. */
export async function browseDir(path) {
  try {
    const res = await FP().browse("data", path, {});
    return res?.dirs ?? [];
  } catch (e) { return []; }
}

/** Pack files (.dungeondraft_pack, .pck) in a data folder (full paths). Empty if the folder does not exist. */
export async function browseFiles(path) {
  try {
    const res = await FP().browse("data", path, { extensions: [".dungeondraft_pack", ".pck"] });
    return (res?.files ?? []).map(f => decodeURIComponent(f));
  } catch (e) { return []; }
}

const seen = new Map();
/** Does this file exist in the data folder? (cached once it does) */
export async function fileExists(path) {
  if (seen.get(path)) return true;
  try {
    const res = await fetch(foundry.utils.getRoute(path.split("/").map(encodeURIComponent).join("/")), { method: "HEAD", cache: "no-store" });
    if (res.ok) { seen.set(path, true); return true; }
  } catch (e) { /* treat as missing */ }
  return false;
}
export const markExists = path => seen.set(path, true);

/** Shrink an image Blob to a small webp thumbnail. Returns null if it cannot be decoded. */
export async function makeThumbnail(blob, max = 160) {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    cv.getContext("2d").drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    return await new Promise(res => cv.toBlob(res, "image/webp", 0.85));
  } catch (e) { return null; }
}
