import { MOD, tr } from "./constants.js";
import { mountBrowser } from "./browser-ui.js";
import { loadLibrary, discoverPacks, getHidden, setHidden, refreshPacks } from "./library.js";
import { inspectPack, importPack } from "./importer.js";
import { loadPackFile, loadPacks, hasPackLoaded, loadedContents, unpackPacks } from "./packfiles.js";
import { Brush } from "./brush.js";

const { ApplicationV2 } = foundry.applications.api;
const esc = s => foundry.utils.escapeHTML?.(String(s)) ?? String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const storage = {
  get: k => { try { return localStorage.getItem(`${MOD}.${k}`); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(`${MOD}.${k}`, v); } catch (e) { /* ignore */ } }
};

/** Single-instance helper for apps whose content we build ourselves. */
class PlainApp extends ApplicationV2 {
  async _renderHTML() { return null; }
  _replaceHTML(result, content) { if (!content.querySelector(".ddt-mount")) content.replaceChildren(Object.assign(document.createElement("div"), { className: "ddt-mount" })); }
  get mountEl() { return this.element.querySelector(".ddt-mount"); }
}

export class BrowserApp extends PlainApp {
  static DEFAULT_OPTIONS = {
    id: "ddt-browser", classes: ["ddt"], tag: "div",
    window: { title: "DDTILES.Browser.Title", icon: "fa-solid fa-cubes", resizable: true, minimizable: true },
    position: { width: 1000, height: 680 }
  };

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    if (this._mounted) return;
    this._mounted = true;
    const mount = this.mountEl;
    mount.style.height = "100%";
    mount.textContent = tr("Loading");
    const packs = await loadLibrary();
    this._ui?.destroy();
    this._ui = mountBrowser(mount, {
      packs, storage,
      onImport: () => ManagerApp.open(),
      onBrush: p => Brush.start(p)
    });
  }

  /** Drop the loaded library so the next render re-reads the packs. */
  reload() { refreshPacks(); this._mounted = false; return this.render(); }

  async _onClose(options) { this._ui?.destroy(); return super._onClose?.(options); }

  static open() {
    const app = foundry.applications.instances.get("ddt-browser") ?? new BrowserApp();
    return app.render({ force: true });
  }
}

export class ManagerApp extends PlainApp {
  static DEFAULT_OPTIONS = {
    id: "ddt-manager", classes: ["ddt"], tag: "div",
    window: { title: "DDTILES.Manager.Title", icon: "fa-solid fa-file-import", resizable: true },
    position: { width: 560, height: 560 }
  };
  pending = [];
  busy = false;
  unpack = true;

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    refreshPacks();
    await this.draw();
  }

  static open() {
    const app = foundry.applications.instances.get("ddt-manager") ?? new ManagerApp();
    return app.render({ force: true });
  }

  async draw() {
    const root = this.mountEl;
    if (!root) return;
    const all = await discoverPacks();
    const installed = all.filter(p => !p.hidden), hiddenPacks = all.filter(p => p.hidden);
    const folder = game.settings.get(MOD, "folder") || "dungeondraft-packs";
    root.className = "ddt-mount ddt-manager";
    root.innerHTML = `
      <div>
        <h3>${tr("Manager.ImportHead")}</h3>
        <p class="ddt-note">${tr("Manager.ImportNote", { folder: esc(folder) })}</p>
        <input type="file" class="ddt-file" accept=".dungeondraft_pack,.pck" multiple ${this.busy ? "disabled" : ""}>
        <label class="ddt-unpack"><input type="checkbox" data-act="unpack" ${this.unpack ? "checked" : ""}> ${tr("Manager.Unpack")}</label>
      </div>
      <div class="ddt-list ddt-pending"></div>
      <div class="ddt-progress" hidden><progress value="0" max="1"></progress><div class="ddt-note ddt-ptext"></div></div>
      <div><h3>${tr("Manager.InWorld")}</h3><div class="ddt-loadall-all" ${installed.length && !this.busy ? "" : "hidden"}><button type="button" data-act="unpackall" title="${tr("Manager.UnpackAllTitle")}"><i class="fa-solid fa-box-open"></i> ${tr("Manager.UnpackAll")}</button></div><div class="ddt-loadall" ${installed.some(p => !hasPackLoaded(p.slug)) ? "" : "hidden"}><button type="button" data-act="loadall"><i class="fa-solid fa-file-circle-check"></i> ${tr("Manager.LoadAll")}</button></div><div class="ddt-list ddt-installed"></div></div>
      <div class="ddt-hiddenbox" ${hiddenPacks.length ? "" : "hidden"}><h3>${tr("Manager.Hidden")}</h3><div class="ddt-list ddt-hiddenlist"></div></div>
      <div class="ddt-footer" ${this.pending.length ? "" : "hidden"}>
        <button type="button" data-act="selall" ${this.busy ? "disabled" : ""}><i class="fa-solid fa-square-check"></i> ${tr("Manager.SelectAll")}</button>
        <button type="button" data-act="impall" ${this.busy ? "disabled" : ""}><i class="fa-solid fa-download"></i> ${tr("Manager.ImportAll")}</button>
      </div>`;
    root.querySelector("[data-act=unpack]").addEventListener("change", ev => { this.unpack = ev.currentTarget.checked; });
    root.querySelector("[data-act=selall]").addEventListener("click", ev => {
      const boxes = [...root.querySelectorAll(".ddt-pending [data-cat]")];
      const all = boxes.every(b => b.checked);
      boxes.forEach(b => { b.checked = !all; });
      ev.currentTarget.innerHTML = `<i class="fa-solid fa-square-check"></i> ${tr(all ? "Manager.SelectAll" : "Manager.DeselectAll")}`;
    });
    root.querySelector("[data-act=impall]").addEventListener("click", () => this.runAll());
    root.querySelector("[data-act=unpackall]")?.addEventListener("click", () => this.unpackAll(installed));
    root.querySelector("[data-act=loadall]")?.addEventListener("click", async () => { await loadPacks(installed.filter(p => !hasPackLoaded(p.slug))); this.draw(); });
    const pend = root.querySelector(".ddt-pending");
    this.pending.forEach((p, idx) => {
      const row = document.createElement("div");
      row.className = "ddt-pack";
      const cats = Object.entries(p.counts).map(([c, n]) =>
        `<label><input type="checkbox" data-cat="${esc(c)}" ${(p.fromLoaded ? c !== "objects" : c === "objects") ? "checked" : ""}> ${esc(c)} (${n})</label>`).join("");
      row.innerHTML = `<div class="grow"><strong>${esc(p.meta.name)}</strong><small>${esc(p.meta.author ?? "")}</small>
        <div class="ddt-cats-pick">${cats}</div></div>
        <button type="button" data-act="import" ${this.busy ? "disabled" : ""}><i class="fa-solid fa-download"></i> ${tr("Manager.Import")}</button>`;
      row.querySelector("[data-act=import]").addEventListener("click", () => {
        const categories = [...row.querySelectorAll("[data-cat]:checked")].map(i => i.dataset.cat);
        this.run(p, categories);
      });
      pend.append(row);
    });
    const inst = root.querySelector(".ddt-installed");
    if (!installed.length) inst.innerHTML = `<div class="ddt-note">${tr("Manager.None")}</div>`;
    for (const p of installed) {
      const row = document.createElement("div");
      row.className = "ddt-pack";
      row.innerHTML = `<div class="grow"><strong>${esc(p.name)}</strong><small>${esc(p.author ?? "")} · ${tr("Manager.Images", { count: p.count })} · ${esc(p.path)}</small></div>
        <button type="button" data-act="more" title="${tr("Manager.MoreTitle")}"${hasPackLoaded(p.slug) ? "" : " hidden"}><i class="fa-solid fa-layer-group"></i> ${tr("Manager.More")}</button>
        <button type="button" data-act="load" title="${tr("Manager.LoadTitle")}"${hasPackLoaded(p.slug) ? " disabled" : ""}><i class="fa-solid fa-file-circle-check"></i> ${tr(hasPackLoaded(p.slug) ? "Manager.Ready" : "Manager.Load")}</button>
        <button type="button" data-act="remove" title="${tr("Manager.HideTitle")}"><i class="fa-solid fa-trash"></i></button>`;
      row.querySelector("[data-act=more]").addEventListener("click", () => {
        const c = loadedContents(p.slug);
        if (!c) return ui.notifications.warn(tr("Manager.LoadFirst"));
        this.pending = [c];
        this.draw();
      });
      row.querySelector("[data-act=load]").addEventListener("click", async () => { if (await loadPackFile(p)) this.draw(); });
      row.querySelector("[data-act=remove]").addEventListener("click", async () => {
        const ok = await foundry.applications.api.DialogV2.confirm({
          window: { title: tr("Manager.HideHead") },
          content: `<p>${tr("Manager.HideAsk", { name: esc(p.name), path: esc(p.path) })}</p>`
        });
        if (!ok) return;
        await setHidden([...getHidden(), p.slug]);
        this.draw();
        foundry.applications.instances.get("ddt-browser")?.reload();
      });
      inst.append(row);
    }
    const hl = root.querySelector(".ddt-hiddenlist");
    for (const p of hiddenPacks) {
      const row = document.createElement("div");
      row.className = "ddt-pack";
      row.innerHTML = `<div class="grow"><strong>${esc(p.name)}</strong><small>${tr("Manager.Images", { count: p.count })} · ${esc(p.path)}</small></div>
        <button type="button" data-act="restore"><i class="fa-solid fa-eye"></i> ${tr("Manager.Show")}</button>`;
      row.querySelector("[data-act=restore]").addEventListener("click", async () => {
        await setHidden(getHidden().filter(x => x !== p.slug));
        this.draw();
        foundry.applications.instances.get("ddt-browser")?.reload();
      });
      hl.append(row);
    }
    root.querySelector(".ddt-file").addEventListener("change", async ev => {
      const files = [...ev.currentTarget.files];
      this.pending = [];
      if (files.length) root.querySelector(".ddt-pending").innerHTML = `<div class="ddt-note">${tr("Manager.Reading", { files: esc(files.map(f => f.name).join(", ")) })}</div>`;
      for (const f of files) {
        try { this.pending.push(await inspectPack(f)); }
        catch (e) { ui.notifications.error(`${f.name}: ${e.message}`); }
      }
      this.draw();
    });
  }

  async unpackAll(infos) {
    if (this.busy) return;
    this.busy = true; this.draw();
    const box = this.mountEl.querySelector(".ddt-progress"), bar = box.querySelector("progress"), txt = box.querySelector(".ddt-ptext");
    box.hidden = false; txt.textContent = tr("Manager.Checking");
    try {
      const r = await unpackPacks(infos, (done, total, label) => { bar.max = total; bar.value = done; txt.textContent = `${done} / ${total}  ${label}`; });
      if (r.ok) ui.notifications.info(r.copied ? tr("Manager.Copied", { count: r.copied }) : tr("Manager.AllThere"));
      else ui.notifications.warn(tr("Manager.SomeFailed"));
    } catch (e) { console.error(MOD, e); ui.notifications.error(tr("Manager.CopyFailed", { error: e.message })); }
    this.busy = false; this.draw();
  }

  /** Import every pack in the list with the kinds that are ticked right now. */
  async runAll() {
    const rows = [...this.mountEl.querySelectorAll(".ddt-pending .ddt-pack")];
    const jobs = this.pending.map((pack, i) => ({ pack, categories: [...(rows[i]?.querySelectorAll("[data-cat]:checked") ?? [])].map(b => b.dataset.cat) }));
    const todo = jobs.filter(j => j.categories.length);
    if (!todo.length) return ui.notifications.warn(tr("Manager.TickOne"));
    for (const j of todo) await this.run(j.pack, j.categories);
  }

  async run(pack, categories) {
    if (this.busy) return;
    if (!categories.length) return ui.notifications.warn(tr("Manager.TickOne"));
    this.busy = true;
    this.draw();
    const root = this.mountEl;
    const box = root.querySelector(".ddt-progress"), bar = box.querySelector("progress"), txt = box.querySelector(".ddt-ptext");
    box.hidden = false;
    try {
      const res = await importPack(pack, {
        categories, unpack: this.unpack,
        onProgress: (done, total, label) => { bar.max = total; bar.value = done; txt.textContent = `${done} / ${total}  ${label}`; }
      });
      ui.notifications.info(tr("Manager.Imported", { count: res.count, name: pack.meta.name }));
      this.pending = this.pending.filter(p => p !== pack);
    } catch (e) {
      console.error(MOD, e);
      ui.notifications.error(tr("Manager.ImportFailed", { error: e.message }));
    }
    this.busy = false;
    this.draw();
    foundry.applications.instances.get("ddt-browser")?.reload();
  }
}
