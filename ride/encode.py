"""Turns rendered frames into the film, the single pictures and the manifest.json of the site.

python encode.py --out ../site/ride wide=<folder> [tall=<folder> contact-wide=<folder> contact-tall=<folder>] [--every 2]

Each folder is the --out of scene.py. Only the named ways are written, the others stay as they are.
With --every 2 the film has only every second picture, and the stops.
The first picture of the ride is there in two sizes, because the page shows it before everything else.
The film is for the ride, see film.py. Every tenth picture is there as a file as well, for browsers that can't decode the film.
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
QUALITY = {"av1": 36, "h264": 25}  # only in motion, where each picture is there for a hundredth of a second. At rest the stills take over


def size_from(file):
    with Image.open(file) as picture:
        return picture.size


def shown(row, size=None):
    """A picture with 8 bits for each color, smaller if a size is given."""
    if size:  # Pillow makes only single channels with decimals smaller
        row = np.stack([np.asarray(Image.fromarray(row[..., i].astype(np.float32)).resize(size, Image.Resampling.LANCZOS)) for i in range(3)], axis=-1)
    return Image.fromarray((np.clip(row, 0, 65535) / 257).round().astype(np.uint8))


def fresh(row, share):
    """The morning at the last screen: deeper shadows, a warm sky and stronger colors, as on a clear day after rain. Share runs from 0 to 1."""
    color = row / 65535
    light = (color @ np.array((0.2126, 0.7152, 0.0722)))[..., None]
    part = np.clip(light / 0.8, 1e-4, 1)  # the mist is brighter than 0.8 and keeps its light
    strong = light + (color - light) * 1.9
    tone = np.array((0.92, 0.99, 1.06)) * (1 - part) + np.array((1.04, 1.0, 0.96)) * part  # more blue in the shadows makes the asphalt look painted
    done = np.clip(strong * part ** 0.5 * tone, 0, 1)
    return ((color + (done - color) * share) * 65535).round().astype(np.uint16)


def chosen(total, stops, every):
    """The numbers of the rendered pictures for the film. A stop takes the place of its neighbour, because the camera rests exactly on it."""
    numbers = list(range(0, total, every))
    for frame in [*stops, total - 1]:
        numbers[min(round(frame / every), len(numbers) - 1)] = frame
    return numbers


def rows(files, size):
    """The pictures one after the other, with 16 bits for each color."""
    width, height = size

    def read(file):
        return subprocess.run([os.environ.get("FFMPEG", "ffmpeg"), "-v", "error", "-i", str(file), "-f", "rawvideo", "-pix_fmt", "rgb48le", "-"], stdout=subprocess.PIPE).stdout

    with ThreadPoolExecutor(3) as pool:
        for start in range(0, len(files), 6):  # a few at a time, because each one takes 12 MB
            part = files[start:start + 6]
            for file, data in zip(part, pool.map(read, part)):
                if len(data) != width * height * 6:
                    sys.exit(f"{file} is missing or has another size")
                yield np.frombuffer(data, "<u2").reshape(height, width, 3)


def helper(file, target):
    """Packs the picture of scene.py that says how loose and how near each point is into two gray halves, because a gray WebP stays small and exact.
    On top: above the middle gray how far up a blade of grass, below it how far out on a branch. Under it: how near."""
    with Image.open(file) as picture:
        grass, leaf, near = np.moveaxis(np.asarray(picture.convert("RGB")).astype(np.float32), -1, 0)
    Image.fromarray(np.vstack([128 + (grass - leaf) * 127 / 255, near]).round().astype(np.uint8)).save(target, "WEBP", quality=70, method=6)


def pack(name, frames, size, corners, stops, change, out, stills, helpers):
    """Change: gets a row and its number and gives back the row as the page shows it.
    Stills: for each frame the file of a larger picture, which is there only where the camera rests. Helpers: the same for the moving grass."""
    singles = sorted({*range(0, len(corners), 10), *stops, len(corners) - 1})
    rests = [0, *stops] if stops else [len(corners) - 1]
    target = out / name
    target.mkdir(parents=True, exist_ok=True)
    for old in target.glob("*.webp"):
        old.unlink()
    pool, jobs = ThreadPoolExecutor(6), []

    def save(picture, file, quality):
        jobs.append(pool.submit(picture.save, file, "WEBP", quality=quality, method=6))

    def mixed():
        for frame, row in enumerate(frames):
            row = change(row, frame)
            if frame in singles:
                picture = shown(row)
                save(picture, target / f"{frame:04d}.webp", 62)
                if frame in rests:
                    larger = change(next(rows([stills[frame]], size_from(stills[frame]))), frame) if stills[frame].exists() else row
                    if frame == 0 and stops:
                        save(shown(larger, size), out / f"poster-{name}.webp", 88)
                        save(shown(larger), out / f"poster-{name}-large.webp", 70)  # two dots for each pixel hide what 82 would keep, and it is a third smaller
                    else:
                        save(shown(larger), target / f"still-{frame:04d}.webp", 84)
            yield row

    count, sizes = write_film(mixed(), size, target, QUALITY)
    bends = [frame for frame in rests if helpers[frame].exists()]
    for frame in bends:
        jobs.append(pool.submit(helper, helpers[frame], target / f"bend-{frame:04d}.webp"))
    for job in jobs:
        job.result()
    singles_size = sum(file.stat().st_size for file in target.glob("*.webp"))
    print(f"{name}: {count} pictures, " + ", ".join(f"{kind} {bytes_ / 1e6:.1f} MB" for kind, bytes_ in sizes.items()) + f", {len(singles)} files {singles_size / 1e6:.1f} MB")

    file = out / "manifest.json"
    manifest = json.loads(file.read_text("utf-8")) if file.exists() else {"signs": SIGNS, "sets": {}, "stops": {}, "corners": {}}
    manifest["signs"] = SIGNS
    manifest["sets"][name] = {"width": size[0], "height": size[1], "count": count, "pictures": singles, "stills": rests, "bends": bends, "skies": len(list((out / "sky" / name).glob("*.webp")))}
    if stops:
        manifest["stops"][name] = stops
    manifest["corners"][name] = corners
    file.write_text(json.dumps(manifest, separators=(",", ":")), "utf-8")


def main():
    parser = argparse.ArgumentParser(description="Encodes the frames of the ride and writes manifest.json.")
    parser.add_argument("ways", nargs="+", help="name=folder")
    parser.add_argument("--out", type=pathlib.Path, required=True)
    parser.add_argument("--every", type=int, default=1, help="2 takes only every second picture, and the stops")
    args = parser.parse_args()
    for way in args.ways:
        name, _, folder = way.partition("=")
        folder = pathlib.Path(folder)
        found = json.loads((folder / "corners.json").read_text())
        shot = SHOTS[name.removeprefix("contact-")]
        total, stops = shot.letter, []
        if name in SHOTS:
            places, around = Route().frames(shot)
            total, stops = len(places), [first for first, _ in around]
        numbers = chosen(total, stops, args.every)
        missing = [number for number in numbers if str(number) not in found]
        if missing:
            sys.exit(f"{name}: pictures {missing} are missing")

        def change(row, frame, number=numbers, total=total, length=shot.last * 0.45, ride=bool(stops)):
            if not ride:
                return fresh(row, float(smooth((number[frame] / total - 0.15) / 0.35)))  # it begins in the color of the page
            share = float(smooth((number[frame] - (total - 1 - length)) / length))  # and the ride ends in it
            return (row + (PAGE - row) * share).round().astype(np.uint16) if share else row

        size = size_from(folder / "0000.png")
        larger, bend = folder.with_name(f"still-{name}"), folder.with_name(f"bend-{name}")
        pack(name, rows([folder / f"{number:04d}.png" for number in numbers], size), size, [found[str(number)] for number in numbers],
             [numbers.index(stop) for stop in stops], change, args.out,
             [larger / f"{number:04d}.png" for number in numbers], [bend / f"{number:04d}.png" for number in numbers])


if __name__ == "__main__":
    main()
