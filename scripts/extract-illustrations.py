#!/usr/bin/env python3
"""Extract the 12 approved Pocket Party illustrations from the transparent sheet.

Dev-only tool: requires Pillow, numpy and opencv-python-headless (or opencv-python)
in the local environment. Nothing from this script ships in the runtime app.

Usage:
  python scripts/extract-illustrations.py <source-sheet.png> public/art \
      --contact-sheet output/illustration-extraction/contact-sheet.png
"""
from __future__ import annotations

import argparse
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

# Row-major, left-to-right mapping independent of the app's RTL layout.
NAMES = [
    ["lobby", "career", "coins", "finger"],
    ["telephone", "bluff", "taboo", "artist"],
    ["bara", "mafia", "thirty", "quick"],
]

CANVAS = 320
CONTENT_BOX = 296
LOBBY_CANVAS = 1024
LOBBY_CONTENT_BOX = round(LOBBY_CANVAS * CONTENT_BOX / CANVAS)
DETECT_ALPHA = 16
EDGE_ALPHA = 4
CROP_PAD = 4


def group_components(stats: np.ndarray) -> list[list[tuple[int, int, int, int]]]:
    """Group connected components into 3 rows x 4 illustrations by spatial gaps."""
    boxes = [
        (int(stats[i, 0]), int(stats[i, 1]), int(stats[i, 0] + stats[i, 2]), int(stats[i, 1] + stats[i, 3]))
        for i in range(1, len(stats))
    ]
    # Rows: cluster by vertical position (gap between row bands is ~12px+; rows are ~300px tall).
    rows: list[list[tuple[int, int, int, int]]] = []
    for box in sorted(boxes, key=lambda b: (b[1], b[0])):
        placed = False
        for row in rows:
            top = min(b[1] for b in row)
            bottom = max(b[3] for b in row)
            if not (box[3] < top - 10 or box[1] > bottom + 10):
                row.append(box)
                placed = True
                break
        if not placed:
            rows.append([box])
    rows.sort(key=lambda row: min(b[1] for b in row))
    if len(rows) != 3:
        raise SystemExit(f"Expected 3 rows of illustrations, found {len(rows)}")

    groups: list[list[tuple[int, int, int, int]]] = []
    for row in rows:
        # Columns: merge components whose horizontal intervals overlap.
        cols: list[list[tuple[int, int, int, int]]] = []
        for box in sorted(row, key=lambda b: b[0]):
            if cols and box[0] <= max(b[2] for b in cols[-1]):
                cols[-1].append(box)
            else:
                cols.append([box])
        # A detached speck sitting in a gap still belongs to the nearest column if
        # it overlaps the main artwork; assert the expected four illustrations.
        if len(cols) != 4:
            raise SystemExit(f"Expected 4 illustrations in row, found {len(cols)}")
        groups.extend(cols)
    return groups


def extract(name: str, source: Image.Image, boxes: list[tuple[int, int, int, int]]) -> Image.Image:
    left = max(0, min(b[0] for b in boxes) - CROP_PAD)
    top = max(0, min(b[1] for b in boxes) - CROP_PAD)
    right = min(source.width, max(b[2] for b in boxes) + CROP_PAD)
    bottom = min(source.height, max(b[3] for b in boxes) + CROP_PAD)
    region = source.crop((left, top, right, bottom))
    alpha = np.array(region.getchannel("A"))
    ys, xs = np.where(alpha > EDGE_ALPHA)
    if len(xs) == 0:
        raise SystemExit(f"No visible pixels for {name}")
    tight = region.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    scale = CONTENT_BOX / max(tight.width, tight.height)
    new_size = (max(1, round(tight.width * scale)), max(1, round(tight.height * scale)))
    resized = tight.resize(new_size, Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.alpha_composite(resized, ((CANVAS - new_size[0]) // 2, (CANVAS - new_size[1]) // 2))
    return canvas


def extract_lobby_override(path: Path) -> Image.Image:
    """Normalize the standalone high-resolution lobby illustration to 1024px."""
    source = Image.open(path).convert("RGBA")
    alpha = np.array(source.getchannel("A"))
    if alpha.min() == 255 or int((alpha < 255).sum()) == 0:
        raise SystemExit("Lobby override image has no transparency")
    ys, xs = np.where(alpha > EDGE_ALPHA)
    if len(xs) == 0:
        raise SystemExit("No visible pixels in lobby override image")
    tight = source.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    scale = LOBBY_CONTENT_BOX / max(tight.width, tight.height)
    new_size = (max(1, round(tight.width * scale)), max(1, round(tight.height * scale)))
    resized = tight.resize(new_size, Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (LOBBY_CANVAS, LOBBY_CANVAS), (0, 0, 0, 0))
    canvas.alpha_composite(resized, ((LOBBY_CANVAS - new_size[0]) // 2, (LOBBY_CANVAS - new_size[1]) // 2))
    return canvas


def checkerboard(size: tuple[int, int], cell: int = 16) -> Image.Image:
    bg = Image.new("RGBA", size, (94, 94, 102, 255))
    draw = ImageDraw.Draw(bg)
    for y in range(0, size[1], cell):
        for x in range(0, size[0], cell):
            if (x // cell + y // cell) % 2:
                draw.rectangle([x, y, x + cell - 1, y + cell - 1], fill=(110, 110, 118, 255))
    return bg


def make_contact_sheet(assets: dict[str, Image.Image], target: Path) -> None:
    cell = 320
    label_h = 44
    pad = 24
    cols, rows = 4, 3
    width = cols * cell + (cols + 1) * pad
    height = rows * (cell + label_h) + (rows + 1) * pad + 56
    sheet = checkerboard((width, height))
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 21)
        small = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 15)
    except OSError:
        font = ImageFont.load_default()
        small = ImageFont.load_default()
    draw.text((pad, 16), "Pocket Party illustrations — transparent WebP review", fill=(245, 240, 230, 255), font=font)
    for index, row in enumerate(NAMES):
        for col, name in enumerate(row):
            x = pad + col * (cell + pad)
            y = 56 + pad + index * (cell + label_h + pad)
            preview = assets[name]
            if preview.size != (cell, cell):
                preview = preview.resize((cell, cell), Image.Resampling.LANCZOS)
            sheet.alpha_composite(preview, (x, y))
            draw.rectangle([x, y, x + cell - 1, y + cell - 1], outline=(235, 230, 220, 110))
            draw.text((x + 2, y + cell + 9), f"{index * 4 + col + 1} · {name}.webp", fill=(245, 240, 230, 255), font=small)
    target.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(target, "PNG", optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("out_dir", type=Path)
    parser.add_argument("--contact-sheet", type=Path)
    parser.add_argument(
        "--lobby-art",
        type=Path,
        help="Optional standalone high-resolution lobby PNG; replaces the sheet's lobby cell with a 1024×1024 WebP.",
    )
    args = parser.parse_args()

    source = Image.open(args.source).convert("RGBA")
    alpha = np.array(source.getchannel("A"))
    if alpha.min() == 255 or int((alpha < 255).sum()) == 0:
        raise SystemExit("Source image has no transparency")

    mask = (alpha > DETECT_ALPHA).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    if count < 13:
        raise SystemExit(f"Too few illustration components detected: {count - 1}")
    groups = group_components(stats)

    lobby_override = extract_lobby_override(args.lobby_art) if args.lobby_art else None
    args.out_dir.mkdir(parents=True, exist_ok=True)
    assets: dict[str, Image.Image] = {}
    for idx, boxes in enumerate(groups):
        name = NAMES[idx // 4][idx % 4]
        if name == "lobby" and lobby_override is not None:
            asset = lobby_override
            quality = 92
        else:
            asset = extract(name, source, boxes)
            quality = 88
        assets[name] = asset
        out = args.out_dir / f"{name}.webp"
        asset.save(out, "WEBP", quality=quality, method=6, alpha_quality=100)
        print(f"{out} {asset.width}x{asset.height} {out.stat().st_size} bytes")

    if args.contact_sheet:
        make_contact_sheet(assets, args.contact_sheet)


if __name__ == "__main__":
    main()
