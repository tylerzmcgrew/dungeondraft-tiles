/**
 * The asset browser, as plain DOM so it can be mounted in any element.
 * ctx = { packs, onPlace(payload,event), onImport(), storage }
 *   packs: [{slug,name,items:[{name,category,folders,tags,w,h,colorable,src,url,pack,packSlug}]}]
 */
const PAGE = 240;
const norm = s => String(s).toLowerCase().replace(/[_\-]+/g, " ");
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const CAT_LABEL = { objects: "Objects", paths: "Paths", patterns: "Patterns", terrain: "Terrain", walls: "Walls", portals: "Portals", lights: "Lights", roofs: "Roofs", materials: "Materials" };
const catLabel = c => CAT_LABEL[c] ?? c[0].toUpperCase() + c.slice(1);

export function mountBrowser(root, ctx) {
  const store = ctx.storage ?? { get: () => null, set: () => {} };
  const all = ctx.packs.flatMap(p => p.items.map(i => ({ ...i, hay: norm([i.name, i.pack, ...i.tags, ...i.folders].join(" ")) })));
  const S = {
    q: "", pack: "", cat: "", tags: new Set(), tagQ: "",
    size: Number(store.get("size")) || 110,
    tint: store.get("tint") || "#ffffff",
    scale: Number(store.get("scale")) || 1,
    shown: 0, list: []
  };
  root.replaceChildren();
  root.classList.add("ddt-browser");

  if (!all.length) {
    root.append(el("div", { class: "ddt-empty" },
      el("h3", {}, "No Dungeondraft packs imported yet"),
      el("p", {}, "Import a .dungeondraft_pack file to browse its objects and drop them on the scene as tiles."),
      el("button", { type: "button", onclick: () => ctx.onImport?.() }, el("i", { class: "fa-solid fa-file-import" }), " Import packs")));
    return { destroy() {} };
  }

  // ---- header ----
  const search = el("input", { type: "search", class: "ddt-search", placeholder: "Search objects, tags, folders…", autocomplete: "off" });
  const packSel = el("select", { class: "ddt-pack" }, el("option", { value: "" }, "All packs"), ctx.packs.map(p => el("option", { value: p.slug }, p.name)));
  const cats = [...new Set(all.map(i => i.category))].sort((a, b) => (a === "objects" ? -1 : b === "objects" ? 1 : a.localeCompare(b)));
  const catBar = el("div", { class: "ddt-cats" });
  const zoom = el("input", { type: "range", min: 60, max: 240, step: 10, value: S.size, title: "Thumbnail size" });
  const tint = el("input", { type: "color", value: S.tint, title: "Tint for colorable objects (drag a tinted object to place it with this color)" });
  const scaleSel = el("select", { title: "Size of placed tiles" }, [0.25, 0.5, 0.75, 1, 1.5, 2, 3].map(v => el("option", { value: v, selected: v === S.scale ? "" : null }, `×${v}`)));
  const importBtn = el("button", { type: "button", class: "ddt-import", title: "Import / manage packs", onclick: () => ctx.onImport?.() }, el("i", { class: "fa-solid fa-file-import" }));
  const header = el("div", { class: "ddt-header" },
    el("div", { class: "ddt-row" }, search, packSel, importBtn),
    el("div", { class: "ddt-row" }, catBar,
      el("label", { class: "ddt-ctl" }, el("i", { class: "fa-solid fa-magnifying-glass-plus" }), zoom),
      el("label", { class: "ddt-ctl", title: "Tint" }, el("i", { class: "fa-solid fa-palette" }), tint),
      el("label", { class: "ddt-ctl", title: "Size of placed tiles" }, el("i", { class: "fa-solid fa-up-right-and-down-left-from-center" }), scaleSel)));

  // ---- sidebar (tags) ----
  const tagQ = el("input", { type: "search", class: "ddt-tagq", placeholder: "Filter tags…", autocomplete: "off" });
  const tagList = el("div", { class: "ddt-taglist" });
  const clear = el("button", { type: "button", class: "ddt-clear", onclick: () => { S.tags.clear(); S.q = ""; search.value = ""; refresh(); } }, "Clear filters");
  const side = el("aside", { class: "ddt-side" }, el("div", { class: "ddt-sidehead" }, "Tags", clear), tagQ, tagList);

  // ---- grid ----
  const grid = el("div", { class: "ddt-grid" });
  const sentinel = el("div", { class: "ddt-sentinel" });
  const main = el("div", { class: "ddt-main" }, grid, sentinel);
  const status = el("div", { class: "ddt-status" });
  const body = el("div", { class: "ddt-body" }, side, main);
  root.append(header, body, status);

  const setCols = () => root.style.setProperty("--ddt-size", `${S.size}px`);
  setCols();

  const pool = () => all.filter(i => (!S.pack || i.packSlug === S.pack) && (!S.cat || i.category === S.cat));
  const matches = i => {
    for (const t of S.tags) if (!i.tags.includes(t)) return false;
    const words = norm(S.q).split(/\s+/).filter(Boolean);
    return words.every(w => i.hay.includes(w));
  };

  function renderCats() {
    catBar.replaceChildren(
      el("button", { type: "button", class: S.cat === "" ? "on" : "", onclick: () => { S.cat = ""; S.tags.clear(); refresh(); } }, "All"),
      ...cats.map(c => el("button", { type: "button", class: S.cat === c ? "on" : "", onclick: () => { S.cat = c; S.tags.clear(); refresh(); } }, catLabel(c))));
  }

  function renderTags(base) {
    const counts = new Map();
    for (const i of base) for (const t of i.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    const q = norm(S.tagQ).trim();
    const rows = [...counts].filter(([t]) => !q || norm(t).includes(q)).sort((a, b) => natural.compare(a[0], b[0]));
    tagList.replaceChildren(...(rows.length ? rows.map(([t, n]) =>
      el("button", { type: "button", class: "ddt-tag" + (S.tags.has(t) ? " on" : ""), onclick: () => { S.tags.has(t) ? S.tags.delete(t) : S.tags.add(t); refresh(); } },
        el("span", {}, t), el("em", {}, n))) : [el("div", { class: "ddt-none" }, "No tags")]));
  }

  const payload = i => ({
    type: "DDTile", src: i.src, thumb: i.thumb, pack: i.packSlug, orig: i.orig, w: i.w, h: i.h, scale: S.scale,
    tint: i.colorable ? S.tint : null, name: i.name, category: i.category
  });

  function card(i) {
    const img = el("img", { src: i.url, loading: "lazy", draggable: "false", alt: i.name });
    img.addEventListener("error", () => { img.style.visibility = "hidden"; }, { once: true });
    const c = el("div", { class: "ddt-item", draggable: "true", title: `${i.name}\n${i.pack} / ${i.folders.join(" / ")}\n${i.w}×${i.h}px${i.colorable ? "\nColorable" : ""}` },
      el("div", { class: "ddt-thumb" }, img, i.colorable ? el("i", { class: "fa-solid fa-palette ddt-badge" }) : null),
      el("div", { class: "ddt-name" }, i.name));
    c.addEventListener("dragstart", ev => {
      ev.dataTransfer.setData("text/plain", JSON.stringify(payload(i)));
      ev.dataTransfer.effectAllowed = "copy";
      ev.dataTransfer.setDragImage(img, img.width / 2, img.height / 2);
    });
    c.addEventListener("click", () => { ctx.onBrush?.(payload(i)); root.querySelectorAll(".ddt-item.active").forEach(n => n.classList.remove("active")); c.classList.add("active"); });
    return c;
  }

  function more() {
    const next = S.list.slice(S.shown, S.shown + PAGE);
    grid.append(...next.map(card));
    S.shown += next.length;
  }

  function refresh({ keepTags = false } = {}) {
    renderCats();
    const base = pool();
    S.list = base.filter(matches).sort((a, b) => natural.compare(a.name, b.name) || natural.compare(a.pack, b.pack));
    S.shown = 0;
    grid.replaceChildren();
    if (!S.list.length) grid.append(el("div", { class: "ddt-none" }, "Nothing matches."));
    more();
    if (!keepTags) renderTags(base);
    status.textContent = `${S.list.length} of ${base.length} shown  ·  click an object to brush it onto the scene (Shift+wheel rotate, Alt+wheel size), or drag it onto the scene`;
  }

  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && S.shown < S.list.length) more(); }, { root: main, rootMargin: "400px" });
  io.observe(sentinel);

  search.addEventListener("input", () => { S.q = search.value; refresh({ keepTags: true }); });
  tagQ.addEventListener("input", () => { S.tagQ = tagQ.value; renderTags(pool()); });
  packSel.addEventListener("change", () => { S.pack = packSel.value; S.tags.clear(); refresh(); });
  zoom.addEventListener("input", () => { S.size = Number(zoom.value); store.set("size", S.size); setCols(); });
  tint.addEventListener("change", () => { S.tint = tint.value; store.set("tint", S.tint); });
  scaleSel.addEventListener("change", () => { S.scale = Number(scaleSel.value); store.set("scale", S.scale); });

  refresh();
  return { destroy() { io.disconnect(); } };
}
