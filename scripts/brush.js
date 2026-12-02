/**
 * Brush: pick an asset, see a preview follow the cursor, rotate / resize / mirror it, click to place.
 *   Shift + wheel    rotate 15°          R / Shift+R   rotate 15°
 *   Ctrl/Cmd + wheel rotate 2.5°
 *   Alt + wheel      size ±5%            H / V         mirror
 *   Left click       place               Esc / middle click   stop
 */
import { MOD } from "./constants.js";
import { tileData, placeTile } from "./tiles.js";

/** The transform being edited; pure data so it can be tested without a canvas. */
export class BrushTransform {
  constructor(scale = 1) { this.scale = scale; this.rotation = 0; this.flipX = false; this.flipY = false; }
  rotate(deg) { this.rotation = (((this.rotation + deg) % 360) + 360) % 360; }
  resize(f) { this.scale = Math.min(20, Math.max(0.05, this.scale * f)); }
  /** Apply a wheel event's modifiers. Returns true if it was a brush gesture. */
  wheel({ deltaY = 0, deltaX = 0, shiftKey, ctrlKey, metaKey, altKey }) {
    let d = deltaY || (shiftKey ? deltaX : 0);
    if (!d || !(shiftKey || ctrlKey || metaKey || altKey)) return false;
    const up = d < 0;
    if (altKey) this.resize(up ? 1.05 : 1 / 1.05);
    else if (ctrlKey || metaKey) this.rotate(up ? 2.5 : -2.5);
    else this.rotate(up ? 15 : -15);
    return true;
  }
  /** Apply a key press (event.code). Returns true if handled. */
  key(code, shiftKey = false) {
    if (code === "KeyR") this.rotate(shiftKey ? -15 : 15);
    else if (code === "KeyH") this.flipX = !this.flipX;
    else if (code === "KeyV") this.flipY = !this.flipY;
    else return false;
    return true;
  }
}

export class Brush {
  static #active = null;
  static get active() { return this.#active; }

  /** Start brushing an asset payload (see browser-ui payload()). */
  static start(payload) {
    if (!canvas?.ready || !canvas.scene) return ui.notifications.warn("Open a scene first.");
    this.stop();
    const b = new Brush(payload);
    this.#active = b;
    b.begin();
  }
  static stop() { this.#active?.end(); this.#active = null; }

  constructor(payload) {
    this.p = payload;
    this.t = new BrushTransform(payload.scale || 1);
    this.pos = null; // last canvas position
    this.busy = false;
    this.cleanups = [];
  }

  get element() { return canvas.app.canvas ?? canvas.app.view; }

  async begin() {
    const load = foundry.canvas?.loadTexture ?? globalThis.loadTexture;
    let tex = null;
    try { tex = await load(this.p.thumb || this.p.src); } catch (e) { /* no preview image */ }
    if (Brush.active !== this) return;
    this.sprite = new PIXI.Sprite(tex ?? PIXI.Texture.WHITE);
    this.sprite.anchor.set(0.5);
    this.sprite.alpha = 0.7;
    this.sprite.eventMode = "none";
    this.sprite.zIndex = 1e6;
    if (this.p.tint && this.p.tint.toLowerCase() !== "#ffffff") this.sprite.tint = Color.from(this.p.tint);
    (canvas.interface ?? canvas.stage).addChild(this.sprite);

    this.hud = Object.assign(document.createElement("div"), { className: "ddt-hud" });
    document.body.append(this.hud);

    const el = this.element;
    const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); this.cleanups.push(() => target.removeEventListener(type, fn, opts)); };
    on(el, "pointermove", ev => this.move(ev), true);
    // Swallow the clicks that would otherwise select / deselect things on the canvas.
    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick"]) {
      on(el, type, ev => this.pointer(type, ev), true);
    }
    on(el, "wheel", ev => this.onWheel(ev), { capture: true, passive: false });
    on(window, "keydown", ev => this.onKey(ev), true);
    this.onCanvasChange = () => Brush.stop();
    Hooks.once("canvasTearDown", this.onCanvasChange);
    this.cleanups.push(() => Hooks.off("canvasTearDown", this.onCanvasChange));
    this.update();
  }

  end() {
    this.cleanups.forEach(f => f());
    this.cleanups = [];
    this.sprite?.parent?.removeChild(this.sprite);
    this.sprite?.destroy();
    this.hud?.remove();
  }

  /** Where the tile would go for the current cursor position. */
  geometry() {
    if (!this.pos) return null;
    const snap = game.settings.get(MOD, "snap");
    return tileData({ ...this.p, scale: this.t.scale }, this.pos.x, this.pos.y, { snap });
  }

  update() {
    const d = this.geometry();
    if (d) {
      this.sprite.visible = true;
      const tex = this.sprite.texture;
      const tw = tex.orig?.width || tex.width || 1, th = tex.orig?.height || tex.height || 1;
      this.sprite.scale.set((d.width / tw) * (this.t.flipX ? -1 : 1), (d.height / th) * (this.t.flipY ? -1 : 1));
      this.sprite.position.set(d.x, d.y); // d.x, d.y is the tile centre (anchor at the middle)
      this.sprite.angle = this.t.rotation;
    } else this.sprite.visible = false;
    const t = this.t;
    this.hud.innerHTML = `<strong>${foundry.utils.escapeHTML(this.p.name ?? "Brush")}</strong> · ×${t.scale.toFixed(2)} · ${t.rotation.toFixed(1)}°${t.flipX ? " · flipped H" : ""}${t.flipY ? " · flipped V" : ""}
      <span>click place · Shift+wheel rotate · Ctrl+wheel fine rotate · Alt+wheel size · H / V mirror · Esc stop</span>`;
  }

  move(ev) {
    this.pos = canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
    this.update();
  }

  pointer(type, ev) {
    if (this.busy || ev.button > 1) return;
    ev.stopImmediatePropagation();
    ev.preventDefault();
    if (type !== "pointerdown") return;
    if (ev.button === 1) return Brush.stop();
    this.move(ev);
    this.place(ev);
  }

  async place(ev) {
    this.busy = true;
    try {
      await placeTile({ ...this.p, scale: this.t.scale, rotation: this.t.rotation, flipX: this.t.flipX, flipY: this.t.flipY },
        this.pos.x, this.pos.y, ev);
    } finally { this.busy = false; }
  }

  onWheel(ev) {
    if (this.busy) return;
    if (this.t.wheel(ev)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.update();
    }
  }

  onKey(ev) {
    if (this.busy || ev.target?.closest?.("input, textarea, select, [contenteditable]")) return;
    if (ev.code === "Escape") { ev.preventDefault(); ev.stopPropagation(); return Brush.stop(); }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (this.t.key(ev.code, ev.shiftKey)) { ev.preventDefault(); ev.stopPropagation(); this.update(); }
  }
}
