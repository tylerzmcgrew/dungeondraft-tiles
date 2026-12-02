/** Turning a dragged / double-clicked asset into a Tile on the current scene. */
import { MOD } from "./constants.js";
import { ensureAsset } from "./packfiles.js";

/** Build the tile data for an asset payload at canvas position (x, y) = tile centre. */
export function tileData(p, x, y, { snap = false } = {}) {
  const ppsq = Number(game.settings.get(MOD, "pxPerSquare")) || 256;
  const k = (canvas.dimensions.size / ppsq) * (p.scale || 1);
  const width = Math.round(p.w * k), height = Math.round(p.h * k);
  let pos = { x: x - width / 2, y: y - height / 2 };
  if (snap) {
    try { pos = canvas.grid.getSnappedPoint(pos, { mode: CONST.GRID_SNAPPING_MODES.TOP_LEFT_CORNER }); }
    catch (e) { /* gridless or old API: leave unsnapped */ }
  }
  const sort = Math.max(-1, ...canvas.scene.tiles.map(t => t.sort ?? 0)) + 1;
  // Foundry v14: x,y is where the tile's anchor sits, and new tiles are anchored at their middle, so give the centre.
  const data = { texture: { src: p.src, anchorX: 0.5, anchorY: 0.5 }, x: Math.round(pos.x + width / 2), y: Math.round(pos.y + height / 2), width, height, sort };
  if (p.rotation) data.rotation = p.rotation;
  if (p.flipX) data.texture.scaleX = -1;
  if (p.flipY) data.texture.scaleY = -1;
  if (p.tint && p.tint.toLowerCase() !== "#ffffff") data.texture.tint = p.tint;
  return data;
}

export async function placeTile(p, x, y, event) {
  if (!canvas?.scene) return ui.notifications.warn("Open a scene first.");
  if (!(await ensureAsset(p))) return null; // unpack the full image from the pack file first
  const snap = game.settings.get(MOD, "snap") !== !!event?.shiftKey; // Shift inverts the setting
  const [tile] = await canvas.scene.createEmbeddedDocuments("Tile", [tileData(p, x, y, { snap })]);
  if (!canvas.tiles.active) canvas.tiles.activate();
  return tile;
}

/** Centre of what the GM is currently looking at. */
export const viewCentre = () => ({ x: canvas.stage.pivot.x, y: canvas.stage.pivot.y });

export function registerDrop() {
  Hooks.on("dropCanvasData", (cnv, data, event) => {
    if (data?.type !== "DDTile") return;
    if (!game.user.isGM) return false;
    placeTile(data, data.x, data.y, event);
    return false;
  });
}
