"""Extras for the page: masks of the sky, maps for moving grass, and a still picture of the road in full morning light.

python extras.py --out <folder> masks     sky/wide/0000.webp ...: white where the sky is, for a title behind the hills
python extras.py --out <folder> title     only the first mask of each format
python extras.py --out <folder> bend      bend-wide/0000.png ...: for each place where the camera rests, what the wind can move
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

import materials
import scene as ride
from route import EYE, LANE, SHOTS

MASKS = {"wide": (50, 960), "tall": (35, 450)}  # number of frames, width
TITLE = {"wide": 3840, "tall": 1440}  # width of the first mask: the page rests there, so its edge has to be sharp
MORNING = {"wide": (2400, 1200, 27, 0.70), "tall": (1080, 1620, 30, 0.70)}  # width, height, lens, horizon from the top


def render_masks(out, only_first=False):
    scene = ride.set_up(SHOTS["wide"], 960, 48)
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
            target = out / "sky" / name
            target.mkdir(parents=True, exist_ok=True)
            places, _ = ride.route.frames(shot)
            for frame in range(1 if only_first else count):
                across = width if frame else TITLE[name]
                scene.render.resolution_x, scene.render.resolution_y = across, round(across * shot.height / shot.width)
                ride.set_view(places[frame], shot, camera, lamps)
                for thing in ("haze", "mist"):
                    bpy.data.objects[thing].hide_render = True
                bpy.ops.render.render(write_still=True)
                with Image.open(picture) as image:
                    ground = np.asarray(image.convert("RGBA"))[..., 3]
                mask = np.full((*ground.shape, 4), 255, np.uint8)
                mask[..., 3] = 255 - ground
                Image.fromarray(mask).save(target / f"{frame:04d}.webp", "WEBP", quality=80, method=6)


def render_bend(out):
    """Maps in the size of the film. Red: grass, 0 at the root to 1 at the tip. Green: trees, 0 on the trunk to 1 on the leaves.
    Blue: closeness of everything, 2 / distance in metres and 1 at most. The sky is black. Plain numbers without a color curve."""
    scene = ride.set_up(SHOTS["wide"], 1920, 64)
    camera, lamps = ride.build(scene)
    scene.compositing_node_group = None
    scene.cycles.use_denoising = scene.cycles.use_adaptive_sampling = False
    scene.cycles.max_bounces = 0
    scene.view_settings.view_transform, scene.view_settings.look, scene.view_settings.exposure = "Raw", "None", 0
    scene.render.image_settings.color_mode, scene.render.image_settings.color_depth = "RGB", "8"
    scene.render.image_settings.compression = 60
    scene.render.dither_intensity = 0
    for node in scene.world.node_tree.nodes:
        if node.type == "BACKGROUND":
            node.inputs["Strength"].default_value = 0
    for material in bpy.data.materials:
        n = materials.Nodes.__new__(materials.Nodes)
        n.tree = material.node_tree
        up = n.attribute("up")
        near = n.math("MINIMUM", n.math("DIVIDE", 2.0, n.add("ShaderNodeCameraData", out="View Distance")), 1.0)
        grass, tree = material.name == "grass", material.name in ("bark", "leaves")
        color = n.add("ShaderNodeCombineColor", Red=up if grass else 0.0, Green=up if tree else 0.0, Blue=near)
        for node in [node for node in material.node_tree.nodes if node.type == "OUTPUT_MATERIAL"]:
            material.node_tree.nodes.remove(node)
        n.surface(n.add("ShaderNodeEmission", Color=color, Strength=1.0))
    for name, shot in SHOTS.items():
        places, stops = ride.route.frames(shot)
        scene.render.resolution_x, scene.render.resolution_y = shot.width, shot.height
        for part, frames in (("bend", [0, *(first for first, _ in stops)]), ("bend-contact", [shot.letter - 1])):
            target = out / f"{part}-{name}"
            target.mkdir(parents=True, exist_ok=True)
            for frame in frames:
                if part == "bend":
                    ride.set_view(places[frame], shot, camera, lamps)
                else:
                    ride.set_letter_view(1.0, shot, camera, lamps)
                for lamp in lamps:
                    lamp.data.energy = 0
                for thing in ("haze", "mist"):
                    bpy.data.objects[thing].hide_render = True
                scene.render.filepath = str(target / f"{frame:04d}.png")
                bpy.ops.render.render(write_still=True)


def render_morning(out):
    target = out / "morning"
    target.mkdir(parents=True, exist_ok=True)
    base = SHOTS["wide"]
    scene = ride.set_up(base, 2400, 192)
    camera, lamps = ride.build(scene)
    ride.brighten_sky(scene.world)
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
    parser.add_argument("what", choices=["masks", "title", "bend", "morning"])
    args = parser.parse_args()
    if args.what in ("bend", "morning"):
        (render_bend if args.what == "bend" else render_morning)(args.out.resolve())
    else:
        render_masks(args.out.resolve(), only_first=args.what == "title")


if __name__ == "__main__":
    main()
