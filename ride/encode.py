"""Turns rendered frames into the pictures and the manifest.json of the site.

python encode.py --wide <folder> --tall <folder> --out ../site/ride [--quality 39]

Each folder is the --out of scene.py. A part of the ride works, too: the frames are numbered again from 0.
"""
import argparse
import json
import pathlib
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

from route import SHOTS, SIGNS, Route, smooth

LIMIT_MB = {"wide": 7.0, "tall": 2.5}
PAGE = (0xDF, 0xE8, 0xF6)


def encode(job):
    source, target, quality, fade = job
    with Image.open(source) as picture:
        pixels = np.asarray(picture.convert("RGB"), float)
    pixels += (np.array(PAGE) - pixels) * fade
    picture = Image.fromarray(pixels.round().astype(np.uint8))
    # The last picture is the plain page color. Without loss, because one step beside it would show as an edge.
    picture.save(target, "WEBP", quality=quality, method=6, lossless=fade == 1)
    return target.stat().st_size


def fade(frame, count, length):
    """Share of the page color in a picture: the last ones run into the background of the page."""
    return float(smooth((frame - (count - 1 - length)) / length))


def main():
    parser = argparse.ArgumentParser(description="Encodes the frames of the ride and writes manifest.json.")
    parser.add_argument("--wide", type=pathlib.Path)
    parser.add_argument("--tall", type=pathlib.Path)
    parser.add_argument("--out", type=pathlib.Path, required=True)
    parser.add_argument("--quality", type=int, default=39, help="WebP quality to start with, lowered until a set is under its limit")
    args = parser.parse_args()

    manifest = {"sets": {}, "signs": SIGNS, "stops": {}, "corners": {}}
    for name in ("wide", "tall"):
        folder = getattr(args, name)
        if not folder:
            continue
        frames = sorted(int(p.stem) for p in folder.glob("*.png") if p.stem.isdigit())
        if not frames:
            sys.exit(f"no frames in {folder}")
        corners = json.loads((folder / "corners.json").read_text())
        with Image.open(folder / f"{frames[0]:04d}.png") as first:
            width, height = first.size

        target = args.out / name
        target.mkdir(parents=True, exist_ok=True)
        for old in target.glob("*.webp"):
            old.unlink()
        places, stops = Route().frames(SHOTS[name])
        length = SHOTS[name].last * 0.45
        encode((folder / f"{frames[0]:04d}.png", args.out / f"poster-{name}.webp", 80, 0.0))
        for quality in range(args.quality, 20, -3):
            jobs = [(folder / f"{frame:04d}.png", target / f"{i:04d}.webp", quality, fade(frame, len(places), length)) for i, frame in enumerate(frames)]
            with ThreadPoolExecutor(6) as pool:
                sizes = list(pool.map(encode, jobs))
            if sum(sizes) / 1e6 <= LIMIT_MB[name]:
                break
        else:
            sys.exit(f"{name} is over {LIMIT_MB[name]} MB even at quality {quality}")

        numbers = np.array(frames)
        inside = [np.flatnonzero((numbers >= a) & (numbers <= b)) for a, b in stops]
        manifest["sets"][name] = {"width": width, "height": height, "count": len(frames)}
        manifest["stops"][name] = [[int(i[0]), int(i[-1])] for i in inside if len(i)]
        manifest["corners"][name] = [corners[str(frame)] for frame in frames]
        print(f"{name}: {len(frames)} frames, {sum(sizes) / 1e6:.2f} MB at quality {quality}, largest {max(sizes) / 1000:.0f} kB")
    (args.out / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")), "utf-8")


if __name__ == "__main__":
    main()
