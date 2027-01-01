"""Turns rendered frames into the film, the single pictures and the manifest.json of the site.

python encode.py --out ../site/ride wide=<folder> [tall=<folder> contact-wide=<folder> contact-tall=<folder>]

Each folder is the --out of scene.py. Only the named ways are written, the others stay as they are.
The film is for the ride, see film.py. Every fifth picture is there as a file as well, for browsers that can't decode the film.
Where the camera stands, a single picture with more detail takes over. It comes from a folder beside <folder> named still-<name>, if there is one.
"""
import argparse
import json
import os
import pathlib
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

from film import write_film
from route import SHOTS, SIGNS, Route, smooth

PAGE = np.array((0xDF, 0xE8, 0xF6)) * 257.0
QUALITY = {"av1": 30, "h264": 23}


def size_of(folder):
    with Image.open(folder / "0000.png") as first:
        return first.size


def rows(folder, size, count):
    """The frames one after the other, with 16 bits for each color."""
    width, height = size
    ffmpeg = subprocess.Popen([os.environ.get("FFMPEG", "ffmpeg"), "-v", "error", "-i", str(folder / "%04d.png"), "-f", "rawvideo", "-pix_fmt", "rgb48le", "-"], stdout=subprocess.PIPE)
    for frame in range(count):
        data = ffmpeg.stdout.read(width * height * 6)
        if len(data) < width * height * 6:
            sys.exit(f"{folder}: picture {frame} is missing")
        yield np.frombuffer(data, "<u2").reshape(height, width, 3)
    ffmpeg.stdout.close()
    ffmpeg.wait()


def pack(name, frames, size, corners, stops, page_share, out, stills=None):
    """page_share: for each frame the share of the page color. stills: the folder with the larger pictures."""
    singles = sorted({*range(0, len(corners), 5), *stops, len(corners) - 1})
    rests = [0, *stops] if stops else [len(corners) - 1]
    target = out / name
    target.mkdir(parents=True, exist_ok=True)
    for old in target.glob("*.webp"):
        old.unlink()
    pool, jobs = ThreadPoolExecutor(6), []

    def mixed():
        for frame, row in enumerate(frames):
            if page_share[frame]:
                row = (row + (PAGE - row) * page_share[frame]).round().astype(np.uint16)
            if frame in singles:
                picture = Image.fromarray((row / 257).round().astype(np.uint8))
                jobs.append(pool.submit(picture.save, target / f"{frame:04d}.webp", "WEBP", quality=62, method=6))
                if frame in rests:
                    larger = Image.open(stills / f"{frame:04d}.png").convert("RGB") if stills else picture
                    jobs.append(pool.submit(larger.save, target / f"still-{frame:04d}.webp", "WEBP", quality=80, method=6))
                if frame == 0 and stops:
                    jobs.append(pool.submit(picture.save, out / f"poster-{name}.webp", "WEBP", quality=84, method=6))
            yield row

    count, sizes = write_film(mixed(), size, target, QUALITY)
    for job in jobs:
        job.result()
    singles_size = sum(file.stat().st_size for file in target.glob("*.webp"))
    print(f"{name}: {count} pictures, " + ", ".join(f"{kind} {bytes_ / 1e6:.1f} MB" for kind, bytes_ in sizes.items()) + f", {len(singles)} files {singles_size / 1e6:.1f} MB")

    file = out / "manifest.json"
    manifest = json.loads(file.read_text("utf-8")) if file.exists() else {"signs": SIGNS, "sets": {}, "stops": {}, "corners": {}}
    manifest["sets"][name] = {"width": size[0], "height": size[1], "count": count, "pictures": singles, "stills": rests, "skies": len(list((out / "sky" / name).glob("*.webp")))}
    if stops:
        manifest["stops"][name] = stops
    manifest["corners"][name] = corners
    file.write_text(json.dumps(manifest, separators=(",", ":")), "utf-8")


def main():
    parser = argparse.ArgumentParser(description="Encodes the frames of the ride and writes manifest.json.")
    parser.add_argument("ways", nargs="+", help="name=folder")
    parser.add_argument("--out", type=pathlib.Path, required=True)
    args = parser.parse_args()
    for way in args.ways:
        name, _, folder = way.partition("=")
        folder = pathlib.Path(folder)
        found = json.loads((folder / "corners.json").read_text())
        corners = [found[str(frame)] for frame in range(len(found))]
        count, stops = len(corners), []
        share = [0] * count
        if name in SHOTS:
            places, around = Route().frames(SHOTS[name])
            if len(places) != count:
                sys.exit(f"{name}: {count} pictures, but the route has {len(places)}")
            stops = [first for first, _ in around]
            length = SHOTS[name].last * 0.45  # the ride ends in the color of the page
            share = [float(smooth((frame - (count - 1 - length)) / length)) for frame in range(count)]
        size = size_of(folder)
        stills = folder.with_name(f"still-{name}")
        pack(name, rows(folder, size, count), size, corners, stops, share, args.out, stills if stills.exists() else None)


if __name__ == "__main__":
    main()
