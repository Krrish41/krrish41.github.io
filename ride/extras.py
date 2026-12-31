"""Two extras for the page: masks of the sky, and a still picture of the road in full morning light.

python extras.py --out <folder> masks     sky/wide/0000.webp ...: white where the sky is, for a title behind the hills
python extras.py --out <folder> morning   morning/wide.png and morning/tall.png
"""
import argparse
import dataclasses
import math
import pathlib
import tempfile

import bpy
import numpy as np
from PIL import Image

import scene as ride
from route import EYE, LANE, SHOTS

MASKS = {"wide": (31, 800), "tall": (16, 360)}  # number of frames, width
MORNING = {"wide": (2400, 1200, 27, 0.70), "tall": (1080, 1620, 30, 0.70)}  # width, height, lens, horizon from the top
PAGE_LIGHT = (0.950, 1.444, 2.687)  # measured: becomes #dfe8f6 with the view settings of set_up()


def render_masks(out):
    scene = ride.set_up(SHOTS["wide"], 800, 48)
    camera, lamps = ride.build(scene)
    scene.compositing_node_group = None
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    # Only the outline counts, so nothing needs a surface.
    for material in bpy.data.materials:
        for node in material.node_tree.nodes:
            if node.type == "OUTPUT_MATERIAL":
                for link in node.inputs[0].links:
                    material.node_tree.links.remove(link)
    with tempfile.TemporaryDirectory() as folder:
        picture = pathlib.Path(folder) / "mask.png"
        scene.render.filepath = str(picture)
        for name, (count, width) in MASKS.items():
            shot = SHOTS[name]
            scene.render.resolution_x, scene.render.resolution_y = width, round(width * shot.height / shot.width)
            target = out / "sky" / name
            target.mkdir(parents=True, exist_ok=True)
            places, _ = ride.route.frames(shot)
            for frame in range(count):
                ride.set_view(places[frame], shot, camera, lamps)
                for thing in ("haze", "mist"):
                    bpy.data.objects[thing].hide_render = True
                bpy.ops.render.render(write_still=True)
                with Image.open(picture) as image:
                    ground = np.asarray(image.convert("RGBA"))[..., 3]
                mask = np.full((*ground.shape, 4), 255, np.uint8)
                mask[..., 3] = 255 - ground
                Image.fromarray(mask).save(target / f"{frame:04d}.webp", "WEBP", quality=80, method=6)


def brighten_sky(world):
    """The upper sky gets the color of the page, the band above the hills keeps its warm light."""
    tree = world.node_tree
    background = next(n for n in tree.nodes if n.type == "BACKGROUND")
    sky = background.inputs["Color"].links[0].from_socket
    n = ride.materials.Nodes.__new__(ride.materials.Nodes)
    n.tree = tree
    up = n.add("ShaderNodeSeparateXYZ", out="Z", Vector=n.add("ShaderNodeTexCoord", out="Generated"))
    tree.links.new(n.mix(n.ramp(up, 0.02, 0.34, 0.25, 1.0), sky, PAGE_LIGHT), background.inputs["Color"])


def render_morning(out):
    target = out / "morning"
    target.mkdir(parents=True, exist_ok=True)
    base = SHOTS["wide"]
    scene = ride.set_up(base, 2400, 192)
    camera, lamps = ride.build(scene)
    brighten_sky(scene.world)
    place = ride.route.stops[-1] + 138
    for name, (width, height, lens, horizon) in MORNING.items():
        ride.set_view(place, dataclasses.replace(base, width=width, height=height), camera, lamps)
        for lamp in lamps:
            lamp.data.energy = 0  # by day the bicycle light is off
        eye = ride.route.at(place, LANE)
        ahead = ride.route.at(place + 60, LANE) - eye
        ride.aim(camera, (*eye, EYE), math.atan2(ahead[1], ahead[0]), 0)
        camera.data.lens, camera.data.shift_y = lens, (horizon - 0.5) * height / width
        scene.render.resolution_x, scene.render.resolution_y = width, height
        scene.render.image_settings.color_depth = "8"
        scene.render.filepath = str(target / f"{name}.png")
        bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=pathlib.Path, required=True)
    parser.add_argument("what", choices=["masks", "morning"])
    args = parser.parse_args()
    (render_masks if args.what == "masks" else render_morning)(args.out.resolve())


if __name__ == "__main__":
    main()
