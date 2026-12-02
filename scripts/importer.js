/**
 * Import a Dungeondraft pack: read the file table, then upload only a small thumbnail of every image
 * plus an index. Full-size images are unpacked later, when an object is placed (see packfiles.js).
 */
import { MOD } from "./constants.js";
import { readPackContents, readPackFile, imageSize, safeSegment, prettyName } from "./pck.js";
import { getPackList, setPackList } from "./library.js";
import { uploadTo, uploadFile, makeThumbnail } from "./files.js";
import { rememberPack } from "./packfiles.js";

const isColorable = img => img.tags.some(t => /colou?rable/i.test(t)) || /(^|_)clr\b|colou?rable/i.test(img.file) || img.folders.some(f => /colou?rable/i.test(f));

/** Read a pack file and describe what it holds, without uploading anything. */
export async function inspectPack(file) {
  const contents = await readPackContents(file);
  const counts = {};
  for (const i of contents.images) counts[i.category] = (counts[i.category] ?? 0) + 1;
  return { file, ...contents, counts };
}

/**
 * @param {object} pack result of inspectPack
 * @param {{categories:string[], onProgress?:(done:number,total:number,label:string)=>void}} opts
 */
export async function importPack(pack, { categories, onProgress = () => {} }) {
  const root = (game.settings.get(MOD, "folder") || "dungeondraft-packs").replace(/^\/+|\/+$/g, "");
  const { meta } = pack;
  const chosen = pack.images.filter(i => categories.includes(i.category));
  if (!chosen.length) throw new Error("Nothing selected to import.");
  const slug = safeSegment(meta.name) || safeSegment(meta.id);
  const base = `${root}/${slug}`;

  const used = new Set();
  const jobs = chosen.map(img => {
    let rel = [img.category, ...img.folders.map(safeSegment), safeSegment(img.file)].join("/");
    let n = 1;
    while (used.has(rel.toLowerCase())) rel = rel.replace(/(\.[^.]+)$/, `-${++n}$1`);
    used.add(rel.toLowerCase());
    return { img, rel };
  });

  let done = 0;
  const total = jobs.length + 1;
  const items = [];
  const queue = [...jobs];
  const worker = async () => {
    while (queue.length) {
      const { img, rel } = queue.shift();
      const blob = readPackFile(pack.file, img.entry, img.type);
      const size = imageSize(new Uint8Array(await blob.slice(0, 64).arrayBuffer()));
      const thumb = await makeThumbnail(blob);
      if (thumb) await uploadTo(`${base}/thumbs/${rel}.webp`, thumb, "image/webp");
      items.push({
        n: prettyName(img.file), p: rel, o: img.rel, c: img.category,
        f: img.folders, t: img.tags, w: size?.w ?? 0, h: size?.h ?? 0,
        k: isColorable(img) ? 1 : 0, th: thumb ? 1 : 0
      });
      onProgress(++done, total, img.file);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));

  items.sort((a, b) => a.p.localeCompare(b.p));
  const index = { id: meta.id, name: meta.name, author: meta.author ?? "", version: meta.version ?? "", items };
  await uploadFile(base, "index.json", new Blob([JSON.stringify(index)], { type: "application/json" }), "application/json");
  onProgress(total, total, "index.json");

  const list = getPackList().filter(p => p.slug !== slug);
  list.push({
    slug, id: meta.id, name: meta.name, author: meta.author ?? "", fileName: pack.file.name,
    path: base, count: items.length, stamp: Date.now()
  });
  list.sort((a, b) => a.name.localeCompare(b.name));
  await setPackList(list);
  rememberPack(slug, pack.file, pack); // placing from this pack won't ask for the file again this session
  return { slug, count: items.length };
}
