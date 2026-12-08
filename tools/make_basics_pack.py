#!/usr/bin/env python3
"""Build "Map Builder Basics.dungeondraft_pack" from the Dungeondraft Map Builder's own art.

Only the map builder's original (MIT) art in its assets/ folder goes into the pack, so the
pack can be shown in screenshots and shared freely.

    python3 -I tools/make_basics_pack.py <map-builder>/assets <output dir>

Layout (Godot 3 PCK, format version 1, like the packs Dungeondraft itself exports):

    res://packs/<id>.json                      copy of pack.json
    res://packs/<id>/pack.json                 name, id, version, author
    res://packs/<id>/data/default.dungeondraft_tags
    res://packs/<id>/preview.png
    res://packs/<id>/textures/objects/<Folder>/<name>.png   props, 256 px per square
    res://packs/<id>/textures/patterns/normal/<name>.webp   floors as patterns
    res://packs/<id>/textures/terrain/<name>.webp           the same floors as terrain
    res://packs/<id>/textures/walls/<name>.png              wall strips
    res://packs/<id>/textures/portals/<name>.png            doors
    res://packs/<id>/thumbnails/<md5 of res path>.png       small previews

The art is drawn at 160 px per grid square; Dungeondraft uses 256, so objects, walls and
doors are scaled by 1.6. Floors are seamless tiles and are packed unchanged (rescaling a
tile to 819 px would blur its wrap-around edges).

Next to the pack the script writes staged/, the exact bytes of every file it packed, so the
pack can be checked file by file.
"""
import hashlib
import io
import json
import os
import struct
import sys

from PIL import Image

PACK_ID = "MapBuilderBasics"
PACK_NAME = "Map Builder Basics"
AUTHOR = "tylerzmcgrew"
VERSION = "1.0.0"
SCALE = 256 / 160
GODOT_VERSION = (3, 2, 1)
TAG_ALL = PACK_NAME

# Object folders, first match wins. Each folder name is also a Dungeondraft tag.
FOLDERS = [
    ("Stairs", {"stairs", "ladder", "hatch", "steps"}),
    ("Lighting", {"light", "fire", "torch", "candle", "lantern", "brazier"}),
    ("Statues", {"statue"}),
    ("Nature", {"plant", "cave", "rock", "stalagmite", "moss", "crystal", "boulder", "puddle",
                "mushroom", "ore", "fern", "flowers", "bush", "hay"}),
    ("Kitchen", {"kitchen", "food", "tavern", "mug", "bottles", "cup"}),
    ("Storage", {"storage", "crate", "barrel", "sack", "chest", "wine", "locker", "wardrobe",
                 "closet", "rope", "treasure"}),
    ("Dungeon", {"crypt", "bones", "skull", "prison", "torture", "cage", "cobweb", "rubble",
                 "ritual", "sarcophagus", "coffin"}),
]
DEFAULT_FOLDER = "Furniture"


def folder_for(item):
    tags = {t.lower() for t in item.get("t", [])}
    for name, words in FOLDERS:
        if tags & words:
            return name
    return DEFAULT_FOLDER


def png_bytes(im):
    buf = io.BytesIO()
    im.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def scaled(path, factor=SCALE):
    im = Image.open(path)
    im = im.convert("RGBA")
    size = (max(1, round(im.width * factor)), max(1, round(im.height * factor)))
    return im.resize(size, Image.LANCZOS)


def thumbnail(data):
    im = Image.open(io.BytesIO(data)).convert("RGBA")
    im.thumbnail((128, 128), Image.LANCZOS)
    return png_bytes(im)


def preview(images):
    """A 4 x 2 grid of objects on a dark background."""
    cell = 128
    out = Image.new("RGBA", (cell * 4, cell * 2), (40, 40, 46, 255))
    for n, data in enumerate(images[:8]):
        im = Image.open(io.BytesIO(data)).convert("RGBA")
        im.thumbnail((cell - 12, cell - 12), Image.LANCZOS)
        x = (n % 4) * cell + (cell - im.width) // 2
        y = (n // 4) * cell + (cell - im.height) // 2
        out.alpha_composite(im, (x, y))
    return png_bytes(out)


def write_pck(path, files):
    """files: list of (res path, bytes). Godot 3 PCK v1, unpadded paths, zero md5s."""
    header = b"GDPC" + struct.pack("<IIII", 1, *GODOT_VERSION) + b"\0" * 64
    table_size = 4 + sum(4 + len(p.encode()) + 8 + 8 + 16 for p, _ in files)
    offset = len(header) + table_size
    table = [struct.pack("<I", len(files))]
    for p, data in files:
        raw = p.encode()
        table.append(struct.pack("<I", len(raw)) + raw + struct.pack("<QQ", offset, len(data)) + b"\0" * 16)
        offset += len(data)
    with open(path, "wb") as f:
        f.write(header)
        f.write(b"".join(table))
        for _, data in files:
            f.write(data)


def build(assets, out_dir):
    index = json.load(open(os.path.join(assets, "index.json"), encoding="utf-8"))
    base = f"res://packs/{PACK_ID}/"
    textures = []  # (path relative to base, bytes, tags)

    for item in index["items"]:
        src = os.path.join(assets, item["p"])
        stem = os.path.splitext(os.path.basename(item["p"]))[0]
        if item["c"] == "objects":
            folder = folder_for(item)
            data = png_bytes(scaled(src))
            textures.append((f"textures/objects/{folder}/{stem}.png", data, [TAG_ALL, folder]))
        elif item["c"] == "patterns":
            data = open(src, "rb").read()
            textures.append((f"textures/patterns/normal/{os.path.basename(src)}", data, [TAG_ALL, "Floors"]))
            textures.append((f"textures/terrain/{os.path.basename(src)}", data, [TAG_ALL, "Floors"]))
        elif item["c"] == "walls":
            textures.append((f"textures/walls/{stem}.png", png_bytes(scaled(src)), [TAG_ALL, "Walls"]))

    doors = os.path.join(assets, "doors")
    for name in sorted(os.listdir(doors)) if os.path.isdir(doors) else []:
        if name.lower().endswith((".png", ".webp")):
            stem = os.path.splitext(name)[0]
            textures.append((f"textures/portals/{stem}.png", png_bytes(scaled(os.path.join(doors, name))), [TAG_ALL, "Doors"]))

    textures.sort(key=lambda t: t[0])
    tags, sets = {}, {}
    for rel, _, ts in textures:
        for t in ts:
            tags.setdefault(t, []).append(rel)
    sets[PACK_NAME] = sorted(tags)

    meta = {"name": PACK_NAME, "id": PACK_ID, "version": VERSION, "author": AUTHOR,
            "custom_color_overrides": {"enabled": False, "min_redness": 0.1, "min_saturation": 0, "red_tolerance": 0.04}}
    meta_bytes = json.dumps(meta, indent="\t").encode()
    tag_bytes = json.dumps({"tags": tags, "sets": sets}, indent="\t").encode()
    objects = [d for r, d, _ in textures if r.startswith("textures/objects/")]

    files = [
        (f"res://packs/{PACK_ID}.json", meta_bytes),
        (base + "data/default.dungeondraft_tags", tag_bytes),
        (base + "pack.json", meta_bytes),
        (base + "preview.png", preview(objects[::max(1, len(objects) // 8)])),
    ]
    thumbs = []
    for rel, data, _ in textures:
        files.append((base + rel, data))
        thumbs.append((base + "thumbnails/" + hashlib.md5((base + rel).encode()).hexdigest() + ".png", thumbnail(data)))
    files += sorted(thumbs)

    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, f"{PACK_NAME}.dungeondraft_pack")
    write_pck(out, files)

    staged = os.path.join(out_dir, "staged")
    for p, data in files:
        dest = os.path.join(staged, p[len("res://"):])
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(data)

    counts = {}
    for rel, _, _ in textures:
        counts[rel.split("/")[1]] = counts.get(rel.split("/")[1], 0) + 1
    print(out, os.path.getsize(out), "bytes", json.dumps(counts))
    return out


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    build(sys.argv[1], sys.argv[2])
