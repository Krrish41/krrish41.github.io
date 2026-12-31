"""Compares the computed corners with rendered pixels: python check_corners.py [--shot wide|tall] [--width 960] [--frames 10,20,30]

The screens are rendered as white areas in the full scene. Along every edge the place where white begins is measured in
the picture and compared with the line between the computed corners. More than 1 pixel off counts as an error,
and so does anything that stands in front of a screen.
"""
import argparse
import pathlib
import shutil
import sys
import tempfile

import bpy
import numpy as np

import materials
import scene as ride
from route import SHOTS, SIGNS


def crossings(mask, line_a, line_b):
    """Distance in pixels between the line from a to b and the edge of the white area, for each pixel row or column it passes."""
    height, width = mask.shape
    steep = abs(line_b[1] - line_a[1]) > abs(line_b[0] - line_a[0])
    (p0, q0), (p1, q1) = [(c[1], c[0]) if steep else (c[0], c[1]) for c in (line_a, line_b)]
    if p0 > p1:
        p0, q0, p1, q1 = p1, q1, p0, q0
    area = mask.T if not steep else mask  # rows of `area` go along the edge
    found = []
    for row in range(max(0, int(p0) + 4), min(area.shape[0], int(p1) - 4)):
        expected = q0 + (row + 0.5 - p0) * (q1 - q0) / (p1 - p0)
        low, high = int(expected) - 6, int(expected) + 7
        if low < 0 or high > area.shape[1]:
            continue
        part = area[row, low:high]
        if abs(part[0] - part[-1]) < 0.9:
            found.append(np.inf)  # no edge within 6 pixels
            continue
        white = part.sum()
        found.append((high - white if part[-1] > part[0] else low + white) - expected)
    return found


def hidden_share(mask, quad):
    """Part of the inside of a screen that is not white, because something stands in front of it."""
    y, x = np.mgrid[0:mask.shape[0], 0:mask.shape[1]] + 0.5
    inside = np.ones(mask.shape, bool)
    for a, b in zip(quad, np.roll(quad, -1, axis=0)):
        inside &= ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / np.hypot(*(b - a)) > 1.5
    return float((mask[inside] < 0.9).mean()) if inside.any() else 0.0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--shot", choices=SHOTS, default="wide")
    parser.add_argument("--width", type=int, default=960)
    parser.add_argument("--keep", type=pathlib.Path, help="folder for the white-and-black pictures")
    parser.add_argument("--frames", type=lambda text: [int(f) for f in text.split(",")], required=True)
    args = parser.parse_args()

    shot = SHOTS[args.shot]
    places, _ = ride.route.frames(shot)
    scene = ride.set_up(shot, args.width, 64)
    camera, lamps = ride.build(scene)
    scene.cycles.use_denoising = False
    scene.compositing_node_group = None
    scene.view_settings.view_transform = "Raw"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0
    scene.render.image_settings.color_mode = "BW"
    white = materials.light("white", (1, 1, 1), 1000)
    for name in SIGNS:
        bpy.data.objects[f"{name} picture"].data.materials[0] = white
    # Everything else has to be black, but it still stands in the scene and could hide a part of a screen.
    for tree in [scene.world.node_tree] + [m.node_tree for m in bpy.data.materials if m != white]:
        for node in tree.nodes:
            if node.type in ("OUTPUT_MATERIAL", "OUTPUT_WORLD"):
                for link in node.inputs[0].links:
                    tree.links.remove(link)
    scene.cycles.max_bounces = 0
    scene.cycles.sample_clamp_direct = 1.0

    worst, covered = 0.0, 0.0
    with tempfile.TemporaryDirectory() as folder:
        for frame in args.frames:
            ride.set_view(places[frame], shot, camera, lamps)
            for name in ("haze", "mist"):
                bpy.data.objects[name].hide_render = True
            corners = ride.corners_in_picture(camera, places[frame], scene.render.resolution_x, scene.render.resolution_y)
            scene.render.filepath = str(pathlib.Path(folder) / "mask.png")
            bpy.ops.render.render(write_still=True)
            image = bpy.data.images.load(scene.render.filepath)
            width, height = image.size
            pixels = np.empty(width * height * image.channels, np.float32)
            image.colorspace_settings.name = "Non-Color"
            image.pixels.foreach_get(pixels)
            mask = np.clip(pixels.reshape(height, width, -1)[::-1, :, 0], 0, 1)
            bpy.data.images.remove(image)
            if args.keep:
                shutil.copy(scene.render.filepath, args.keep / f"{frame:04d}.png")
            for sign, flat in corners.items():
                quad = np.reshape(flat, (4, 2))
                hidden = hidden_share(mask, quad)
                covered = max(covered, hidden)
                off = [abs(v) for k in range(4) for v in crossings(mask, quad[k], quad[(k + 1) % 4])]
                if off:
                    worst = max(worst, max(off))
                    print(f"frame {frame}, screen {sign}: {len(off)} places, mean {np.mean(off):.2f} px, most {max(off):.2f} px, covered {hidden:.2%}", file=sys.stderr)
    print(f"largest distance {worst:.2f} px, largest covered part {covered:.2%}", file=sys.stderr)
    sys.exit(worst > 1 or covered > 0)


if __name__ == "__main__":
    main()
