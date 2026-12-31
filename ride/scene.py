"""Builds the night ride and renders its frames with Cycles. See README.md.

python scene.py --out <folder> [--shot wide|tall] [--frames 10-49:2] [--width 960] [--samples 128] [--stop-file <file>]
"""
import argparse
import json
import math
import pathlib
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import materials
from route import EYE, LANE, ROAD_HALF, SCREEN, SCREEN_BOTTOM, SHOTS, SIGNS, Route, smooth

STILLS = pathlib.Path(__file__).parent.parent / "site" / "videos"
FRAME = 0.12  # width of the frame around a screen
SCREEN_LIGHT = 0.22
WIDE_BEAM, FAR_BEAM = 27000, 44000
rng = np.random.default_rng(192)
route = Route()


# ---------- helpers ----------

def add(name, data, material=None, place=(0, 0, 0), turn=0.0, parent=None):
    thing = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(thing)
    thing.location, thing.rotation_euler, thing.parent = place, (0, 0, turn), parent
    if material:
        data.materials.append(material)
    return thing


def mesh(name, points, faces, smooth_faces=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(np.asarray(points, float).tolist(), [], [list(map(int, f)) for f in faces])
    if smooth_faces:
        data.shade_smooth()
    return data


def box(size, at=(0, 0, 0)):
    x, y, z = (np.array(size) / 2)
    corners = [(i * x + at[0], j * y + at[1], k * z + at[2]) for k in (-1, 1) for j in (-1, 1) for i in (-1, 1)]
    return corners, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]


def rounded_post(wide, deep, radius, bottom, top):
    """Upright post with round edges, also around its upper end."""
    ring = [(sx * (wide / 2 - radius) + radius * math.cos(t), sy * (deep / 2 - radius) + radius * math.sin(t))
            for quarter, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1)))
            for t in np.linspace(quarter, quarter + 1, 5) * math.pi / 2]
    levels = [(bottom, 0.0), (top - radius, 0.0), (top - 0.3 * radius, 0.3 * radius), (top, radius)]
    points = [(x * (1 - 2 * inset / wide), y * (1 - 2 * inset / deep), z) for z, inset in levels for x, y in ring]
    n = len(ring)
    faces = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(levels) - 1) for k in range(n)]
    return points, faces + [tuple(range((len(levels) - 1) * n, len(levels) * n))]


def tube(line, radii, sides=8):
    """Round stick along a line of points."""
    line = np.asarray(line, float)
    points, faces = [], []
    for i, p in enumerate(line):
        d = Vector(line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        a = d.orthogonal().normalized()
        a, b = np.array(a), np.array(d.cross(a))
        for k in range(sides):
            t = 2 * math.pi * k / sides
            points.append(p + radii[i] * (math.cos(t) * a + math.sin(t) * b))
    for i in range(len(line) - 1):
        for k in range(sides):
            m = (k + 1) % sides
            faces.append((i * sides + k, i * sides + m, (i + 1) * sides + m, (i + 1) * sides + k))
    return [tuple(p) for p in points], faces


def join(parts):
    points, faces = [], []
    for p, f in parts:
        faces += [tuple(i + len(points) for i in face) for face in f]
        points += list(p)
    return points, faces


def fbm(x, y, octaves=5, seed=0):
    """Smooth noise from 0 to 1 on a plane."""
    table = np.random.default_rng(seed).random((256, 256))
    total, size, scale = np.zeros_like(x, float), 0.0, 1.0
    for _ in range(octaves):
        i, j = np.floor(x * scale).astype(int), np.floor(y * scale).astype(int)
        u, v = smooth(x * scale - i), smooth(y * scale - j)
        t = lambda a, b: table[(i + a) & 255, (j + b) & 255]
        total += (t(0, 0) * (1 - u) * (1 - v) + t(1, 0) * u * (1 - v) + t(0, 1) * (1 - u) * v + t(1, 1) * u * v) / scale
        size += 1 / scale
        scale *= 2
    return total / size


def beside_road(points):
    """Distance to the edge of the asphalt, negative on it, and the place along the road."""
    road = route.xy[::4]
    nearest, distance = np.empty(len(points), int), np.empty(len(points))
    for start in range(0, len(points), 4000):
        part = points[start:start + 4000]
        d = np.hypot(part[:, None, 0] - road[None, :, 0], part[:, None, 1] - road[None, :, 1])
        nearest[start:start + 4000] = d.argmin(1)
        distance[start:start + 4000] = d.min(1)
    s = route.s[::4][nearest]
    a = route.heading(s)
    off = points - road[nearest]
    left = off[:, 1] * np.cos(a) - off[:, 0] * np.sin(a)
    return distance - ROAD_HALF - np.where(left > 0, route.lay_by(s), 0), s


def height(points, from_edge):
    x, y = points[:, 0], points[:, 1]
    bumps = (fbm(x / 7, y / 7, 4, 1) - 0.5) * 0.7 * smooth((from_edge - 4) / 22)
    hills = 210 * fbm(x / 520, y / 520, 7, 3) ** 2.2 * smooth((from_edge - 90) / 900)
    hills = hills + (6.0 * fbm(x / 46, y / 46, 5, 11) + 3.5 * fbm(x / 9, y / 9, 3, 12) - 4) * smooth((hills - 12) / 40)  # trees on the ridge
    ditch = -0.22 * smooth(from_edge / 0.8) * smooth((3.0 - from_edge) / 1.6)
    return np.where(from_edge < 0, -0.04, -0.03 + bumps + hills + ditch)


# ---------- what stands and lies in the scene ----------

def build_road(lamp):
    s = route.s
    lay_by = route.lay_by(s)
    lanes = np.concatenate([np.linspace(-ROAD_HALF, ROAD_HALF, 9), [0]])
    left = np.repeat(lanes[None, :], len(s), axis=0)
    left[:, -1] = ROAD_HALF + 0.02 + lay_by
    points = np.stack([route.at(s, left[:, k]) for k in range(left.shape[1])], axis=1).reshape(-1, 2)
    camber = -0.018 * np.abs(np.minimum(left, ROAD_HALF)).reshape(-1)
    n = left.shape[1]
    faces = [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k)[::-1] for i in range(len(s) - 1) for k in range(n - 1)]
    data = mesh("road", np.column_stack([points, camber]), faces, True)
    for name, values in (("across", left.reshape(-1)), ("along", np.repeat(s, n))):
        data.attributes.new(name, "FLOAT", "POINT").data.foreach_set("value", values.astype(np.float32))
    add("road", data, materials.asphalt(lamp))


def build_ground():
    soil = materials.ground()
    middle = (route.xy.min(0) + route.xy.max(0)) / 2
    half, step = 490, 1.5
    axis = np.arange(-half, half + step, step)
    x, y = np.meshgrid(axis, axis)
    # The far ground is a set of rings, so that a ridge has as many points as the picture has pixels.
    turn, far = np.meshgrid(np.linspace(0, 2 * np.pi, 2600), np.geomspace(460, 4600, 130))
    for name, x, y, sink in (("near ground", x, y, 0.0), ("far ground", far * np.cos(turn), far * np.sin(turn), 3.0)):
        points = np.column_stack([x.ravel(), y.ravel()]) + middle
        edge, _ = beside_road(points)
        inside = np.abs(points - middle).max(1) < half
        z = height(points, edge) - 0.12 * (edge < 2.5) - sink * inside
        i = np.arange(x.size).reshape(x.shape)
        faces = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], axis=-1).reshape(-1, 4)
        if name == "far ground":
            faces = faces[:, ::-1]
        add(name, mesh(name, np.column_stack([points, z]), faces, True), soil)
    # A fine strip closes the gap between the coarse ground and the edge of the asphalt.
    for side in (-1, 1):
        s = route.s[::2]
        start = ROAD_HALF + (route.lay_by(s) if side > 0 else 0)
        rings = np.array([-0.15, 0.0, 0.25, 0.6, 1.1, 1.8, 2.6, 3.6, 5.0])
        rows = np.stack([route.at(s, side * (start + ring)) for ring in rings], axis=1)
        edge = np.repeat(rings[None, :], len(s), 0)
        z = height(rows.reshape(-1, 2), edge.reshape(-1)) + 0.05 * (fbm(rows[..., 0].ravel() * 2, rows[..., 1].ravel() * 2, 3, 5) - 0.5)
        z = np.where(edge.reshape(-1) <= 0, -0.075, z)
        n = len(rings)
        faces = [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k)[::side] for i in range(len(s) - 1) for k in range(n - 1)]
        add("verge", mesh("verge", np.column_stack([rows.reshape(-1, 2), z]), faces, True), soil)


def scatter(name, data, points, sizes):
    """Many copies of one mesh, each turned at random. Every copy hangs on a small face of a hidden mesh."""
    turns = rng.random(len(points)) * 2 * np.pi
    corners, faces = [], []
    for i, (p, size, t) in enumerate(zip(points, sizes, turns)):
        for k in range(4):
            a = t + k * np.pi / 2
            corners.append((p[0] + size * math.cos(a) / math.sqrt(2), p[1] + size * math.sin(a) / math.sqrt(2), p[2]))
        faces.append(range(i * 4, i * 4 + 4))
    holder = add(f"{name} places", mesh(f"{name} places", corners, faces))
    holder.instance_type = "FACES"
    holder.use_instance_faces_scale = True
    holder.show_instancer_for_render = False
    add(name, data, parent=holder)


def tuft(blades, tall, spread):
    points, faces = [], []
    for _ in range(blades):
        a, lean = rng.random() * 2 * np.pi, rng.random() * 0.75
        root = np.array([*(rng.normal(0, spread, 2)), -0.02])
        out, side = np.array([math.cos(a), math.sin(a), 0]), np.array([-math.sin(a), math.cos(a), 0])
        size, width = tall * (0.45 + 0.75 * rng.random()), 0.0035 + 0.004 * rng.random()
        first = len(points)
        for k in range(4):
            t = k / 3
            middle = root + out * size * lean * t ** 2 + np.array([0, 0, size * (t - 0.35 * lean * t ** 2)])
            w = width * (1 - t) ** 0.7
            points += [middle - side * w, middle + side * w]
        faces += [(first + 2 * k, first + 2 * k + 1, first + 2 * k + 3, first + 2 * k + 2) for k in range(3)]
    return points, faces


def build_grass():
    green = materials.leaves("grass", (0.034, 0.054, 0.013), (0.150, 0.125, 0.050))
    length = route.s[-1] - route.s[0]
    # Tall tufts stand in the field, a low carpet fills the ground between them and thins out in the gravel.
    for name, per_metre, start, shape, wide, kinds, low, high in (
            ("grass", 85, 0.35, 1.7, 1.9, [(46, 0.15 + 0.045 * k, 0.05 + 0.012 * k) for k in range(6)], 0.5, 1.3),
            ("low grass", 120, -0.02, 1.25, 1.7, [(38, 0.05 + 0.018 * k, 0.09) for k in range(4)], 0.5, 1.4)):
        count = int(length * per_metre)
        s = rng.uniform(route.s[0], route.s[-1], count)
        side = rng.choice([-1, 1], count)
        away = start + rng.gamma(shape, wide, count)
        xy = route.at(s, side * (ROAD_HALF + np.where(side > 0, route.lay_by(s), 0) + away))
        edge, _ = beside_road(xy)
        patch = fbm(xy[:, 0] / 2.6, xy[:, 1] / 2.6, 4, 8)
        keep = (edge > 0.04) & (rng.random(count) < 0.25 + 1.6 * smooth((patch - 0.28) / 0.35)) & (rng.random(count) < 0.30 + smooth(edge / 0.8))
        xy, edge, patch = xy[keep], edge[keep], patch[keep]
        points = np.column_stack([xy, height(xy, edge)])
        sizes = low + (high - low) * np.clip(0.55 * rng.random(len(points)) + 0.9 * (patch - 0.25), 0, 1)
        kind = rng.integers(0, len(kinds), len(points))
        for k, form in enumerate(kinds):
            data = mesh(f"{name} {k}", *tuft(*form))
            data.materials.append(green)
            scatter(f"{name} {k}", data, points[kind == k], sizes[kind == k])


def tree(tall):
    """Trunk, branches that split five times, and leaves around their ends."""
    wood, leaf_points, leaf_faces = [], [], []

    def grow(start, direction, length, radius, level):
        line, d = [np.array(start)], np.array(direction)
        for _ in range(4):
            d = d + rng.normal(0, 0.13, 3) + np.array([0, 0, 0.05])
            d /= np.linalg.norm(d)
            line.append(line[-1] + d * length / 4)
        wood.append(tube(line, np.linspace(radius, radius * 0.62, 5), 7 if level < 2 else 4))
        if level >= 3:
            for _ in range(26):
                p = line[rng.integers(1, 5)] + rng.normal(0, 0.24, 3)
                a, b = rng.normal(0, 1, 3), rng.normal(0, 1, 3)
                a, b = a / np.linalg.norm(a) * 0.055, b / np.linalg.norm(b) * 0.032
                first = len(leaf_points)
                leaf_points.extend([p - a, p + b, p + a, p - b])
                leaf_faces.append((first, first + 1, first + 2, first + 3))
        if level == 5:
            return
        for _ in range(3 if level < 2 else 2):
            away = rng.normal(0, 1, 3)
            away /= np.linalg.norm(away)
            grow(line[rng.integers(3, 5)], d * 0.75 + away * 0.72, length * rng.uniform(0.62, 0.82), radius * 0.58, level + 1)

    grow((0, 0, -0.1), (0, 0, 1), tall * 0.34, tall * 0.021, 0)
    return join(wood), (leaf_points, leaf_faces)


def build_trees():
    bark = materials.plain("bark", (0.035, 0.028, 0.022), 0.85)
    foliage = materials.leaves("leaves", (0.016, 0.034, 0.010), (0.045, 0.060, 0.018))
    spots = []
    for s in np.arange(route.s[0], route.s[-1], 5.5):
        for side in (-1, 1):
            if rng.random() < 0.42:
                continue
            at = float(s + rng.uniform(-2.5, 2.5))
            extra = float(route.lay_by(at)) if side > 0 else 0
            xy = route.at(at, side * (ROAD_HALF + extra + 5.0 + rng.gamma(1.5, 9.0)))
            size = rng.uniform(0.7, 1.35)
            if beside_road(xy[None])[0][0] < 4.5:
                continue
            crown = [(xy[0] + dx * size, xy[1] + dy * size, z * size) for dx in (-2.6, 0, 2.6) for dy in (-2.6, 0, 2.6) for z in (0, 1.2, 2.4, 3.6, 5, 6.5, 8)]
            if not route.hides_screen(crown):
                spots.append((*xy, size))
    spots = np.array(spots)
    z = height(spots[:, :2], beside_road(spots[:, :2])[0])
    kind = rng.integers(0, 4, len(spots))
    for k in range(4):
        (wood, wood_faces), (leaf, leaf_faces) = tree(6.2 + 0.7 * k)
        data = mesh(f"tree {k}", list(wood) + [tuple(p) for p in leaf], list(wood_faces) + [tuple(i + len(wood) for i in f) for f in leaf_faces])
        data.materials.append(bark)
        data.materials.append(foliage)
        data.polygons.foreach_set("material_index", [0] * len(wood_faces) + [1] * len(leaf_faces))
        pick = kind == k
        scatter(f"tree {k}", data, np.column_stack([spots[pick, :2], z[pick]]), spots[pick, 2])


def build_posts(lamp):
    white = materials.dirty_white("post", (0.135, 0.135, 0.13))
    red = materials.reflector("post reflector", (1.0, 0.16, 0.05), lamp, 420, 9)
    body = rounded_post(0.11, 0.05, 0.014, -0.05, 0.90)
    data = mesh("post", *join([body, box((0.07, 0.006, 0.15), (0, -0.0265, 0.74))]))
    data.materials.append(white)
    data.materials.append(red)
    for polygon in data.polygons[len(body[1]):]:
        polygon.material_index = 1
    data.shade_auto_smooth(angle=0.7) if hasattr(data, "shade_auto_smooth") else None
    for s in np.arange(route.s[0], route.s[-1], 10.0):
        for side in (-1, 1):
            extra = float(route.lay_by(s)) if side > 0 else 0
            xy = route.at(s, side * (ROAD_HALF + extra + 0.45))
            if not route.hides_screen([(*xy, z) for z in (0, 0.5, 0.9)]):
                add("post", data, place=(*xy, -0.08), turn=float(route.heading(s)) - math.pi / 2 + rng.normal(0, 0.05))


def build_arrow_boards(lamp):
    yellow = materials.reflector("board", (1.0, 0.50, 0.02), lamp, 110, 20)
    black = materials.plain("arrow", (0.008, 0.008, 0.008), 1.0, shine=0.0)
    steel = materials.plain("galvanized", (0.42, 0.43, 0.44), 0.42, 0.9)
    plate, plate_faces = box((0.62, 0.012, 0.76), (0, 0, 1.12))
    arrow = [(-0.16, 0.27), (0.02, 0.27), (0.20, 0), (0.02, -0.27), (-0.16, -0.27), (0.02, 0)]
    arrow = [(x, -0.0075, 1.12 + z) for x, z in arrow]
    pole = tube([(0, 0.035, -0.2), (0, 0.035, 1.45)], [0.03, 0.03], 10)
    data = mesh("arrow board", *join([(plate, plate_faces), (arrow, [(0, 5, 2, 1), (5, 4, 3, 2)]), pole]))
    for m in (yellow, black, steel):
        data.materials.append(m)
    data.polygons.foreach_set("material_index", [0] * 6 + [1] * 2 + [2] * len(pole[1]))
    for stop in route.stops:
        for s in np.arange(stop + 19, stop + 52, 5.0):
            left = ROAD_HALF + float(route.lay_by(s)) + 0.9
            xy = route.at(s, left)
            rider = route.at(s - 17, LANE)
            if not route.hides_screen([(xy[0] + dx, xy[1], z) for dx in (-0.35, 0.35) for z in (0, 0.7, 1.1, 1.5)]):
                add("arrow board", data, place=(*xy, -0.1), turn=math.atan2(*(xy - rider)[::-1]) - math.pi / 2)


def build_wires():
    """Concrete poles with three wires on the right side."""
    concrete = materials.plain("concrete", (0.30, 0.29, 0.27), 0.85)
    dark = materials.plain("wire", (0.02, 0.02, 0.02), 0.6)
    pole = join([tube([(0, 0, -0.5), (0, 0, 8.2)], [0.15, 0.09], 8), box((1.7, 0.09, 0.09), (0, 0, 7.7)),
                 *[tube([(x, 0, 7.72), (x, 0, 7.95)], [0.045, 0.03], 8) for x in (-0.75, 0, 0.75)]])
    data = mesh("pole", *pole)
    data.materials.append(concrete)
    tops = []
    for s in np.arange(route.s[0] + 12, route.s[-1], 34.0):
        xy, a = route.at(s, -(ROAD_HALF + 4.2)), float(route.heading(s))
        if route.hides_screen([(*xy, z) for z in np.arange(0, 8.5, 0.5)]):
            continue
        add("pole", data, place=(*xy, 0), turn=a - math.pi / 2)
        tops.append([(xy[0] + x * math.sin(a), xy[1] - x * math.cos(a), 7.95) for x in (-0.75, 0, 0.75)])
    lines = []
    for one, two in zip(tops, tops[1:]):
        for a, b in zip(one, two):
            t = np.linspace(0, 1, 13)[:, None]
            line = np.array(a) * (1 - t) + np.array(b) * t
            line[:, 2] -= 0.7 * 4 * (t * (1 - t))[:, 0]
            if not route.hides_screen(line):
                lines.append(tube(line, [0.011] * 13, 4))
    add("wires", mesh("wires", *join(lines)), dark)


def light_of(name):
    """8 x 5 colors of a recording, all recordings equally bright. Dark ones would hardly light the road otherwise."""
    image = bpy.data.images.load(str(STILLS / f"{name}.webp"), check_existing=True)
    width, tall = image.size
    pixels = np.empty(width * tall * 4, np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(tall, width, 4)[::-1, :, :3].astype(float) ** 2.2
    pixels = pixels[:tall // 5 * 5, :width // 8 * 8]
    small = pixels.reshape(5, tall // 5, 8, width // 8, 3).mean((1, 3))
    small = 0.65 * small + 0.35 * small.mean((0, 1))
    grey = (small @ [0.2126, 0.7152, 0.0722])[..., None]
    small = np.maximum(grey + 1.1 * (small - grey), 0)
    return small / grey.mean()


def build_screens():
    metal = materials.plain("screen frame", (0.03, 0.031, 0.034), 0.45, 0.6)
    concrete = materials.plain("screen foot", (0.10, 0.10, 0.095), 0.8)
    w, h = SCREEN
    middle = SCREEN_BOTTOM + h / 2
    # Built facing -y. The picture lies almost flush in its frame, so that the frame never covers a part of it.
    frame = join([box((w + 2 * FRAME, 0.35, FRAME), (0, 0.172, middle + side * (h + FRAME) / 2)) for side in (-1, 1)]
                 + [box((FRAME, 0.35, h), (side * (w + FRAME) / 2, 0.172, middle)) for side in (-1, 1)]
                 + [box((w, 0.05, h), (0, 0.29, middle))]
                 + [box((0.16, 0.16, SCREEN_BOTTOM + 0.3), (x, 0.2, (SCREEN_BOTTOM - 0.3) / 2)) for x in (-3.2, -1.1, 1.1, 3.2)]
                 + [tube([(x, 0.35, middle + 1), (x, 2.3, -0.1)], [0.06, 0.06], 8) for x in (-3.2, 0, 3.2)])
    foot = box((w - 0.6, 0.7, 0.34), (0, 0.25, 0.02))
    picture = [(-w / 2, 0, middle - h / 2), (w / 2, 0, middle - h / 2), (w / 2, 0, middle + h / 2), (-w / 2, 0, middle + h / 2)]
    for i, name in enumerate(SIGNS):
        place, turn = (*route.signs[i], 0), route.sign_angle(i) + math.pi / 2
        add(f"{name} frame", mesh("frame", *frame), metal, place, turn)
        add(f"{name} foot", mesh("foot", *foot), concrete, place, turn)
        data = mesh("picture", picture, [(0, 1, 2, 3)])
        data.uv_layers.new().data.foreach_set("uv", [0, 0, 1, 0, 1, 1, 0, 1])
        add(f"{name} picture", data, materials.screen(name, light_of(name)), place, turn)


def build_far_lights():
    """A few lit windows and lamps of villages between road and hills."""
    warm = [materials.light(f"far light {k}", color, 60) for k, color in enumerate([(1, 0.62, 0.28), (1, 0.78, 0.5), (0.85, 0.92, 1)])]
    ball = [mesh(f"lamp {k}", *tube([(0, 0, -0.5), (0, 0, -0.3), (0, 0, 0.3), (0, 0, 0.5)], [0.1, 0.5, 0.5, 0.1], 8)) for k in range(3)]
    for data, material in zip(ball, warm):
        data.materials.append(material)
    middle = (route.xy.min(0) + route.xy.max(0)) / 2
    for _ in range(26):
        a, far = rng.uniform(0, 2 * np.pi), rng.uniform(650, 1500)
        village = middle + far * np.array([math.cos(a), math.sin(a)])
        for _ in range(rng.integers(3, 13)):
            xy = village + rng.normal(0, 45, 2)
            z = height(xy[None], beside_road(xy[None])[0])[0] + rng.uniform(3, 8)
            lamp = add("far light", ball[rng.choice(3, p=[0.55, 0.3, 0.15])], place=(*xy, z))
            lamp.scale = [rng.uniform(0.5, 1.1)] * 3


def build_haze():
    low, high = route.xy.min(0) - 160, route.xy.max(0) + 160
    size, middle = high - low, (low + high) / 2
    add("haze", mesh("haze", *box((*size, 34), (*middle, 15))), materials.haze("haze"))
    # In the morning a low layer lies in the fields behind the last screen. Its top is below the eyes of the rider.
    way = route.at(np.arange(route.stops[-1] + 34, route.s[-1], 5.0), 0.0)
    low, high = way.min(0) - 170, way.max(0) + 170
    add("mist", mesh("mist", *box((*(high - low), 1.6), (*((low + high) / 2), 0.25))), materials.haze("mist"))


def spot(name, watts, degrees, blend, color):
    data = bpy.data.lights.new(name, "SPOT")
    data.energy, data.spot_size, data.spot_blend, data.color = watts, math.radians(degrees), blend, color
    data.shadow_soft_size = 0.03
    data.volume_factor = 0.12  # otherwise the haze right in front of the camera hides the road
    data.use_nodes = True
    materials.beam(data)
    return add(name, data)


# ---------- camera and picture ----------

def aim(thing, place, heading, down):
    """Lamps and cameras look along their own -z."""
    direction = Vector((math.cos(heading) * math.cos(down), math.sin(heading) * math.cos(down), -math.sin(down)))
    thing.matrix_world = Matrix.Translation(place) @ direction.to_track_quat("-Z", "Y").to_matrix().to_4x4()


def set_view(s, shot, camera, lamps):
    for i, name in enumerate(SIGNS):
        bpy.data.materials[name].node_tree.nodes["power"].outputs[0].default_value = SCREEN_LIGHT * route.power(i, s)
    morning = route.morning(s)
    bpy.context.scene.world.node_tree.nodes["morning"].outputs[0].default_value = morning ** 2.4
    for name, density in (("haze", 0.0018 + 0.0045 * morning ** 2), ("mist", 0.030 * max(0.0, morning - 0.2) / 0.8)):
        bpy.data.materials[name].node_tree.nodes["density"].outputs[0].default_value = density
        bpy.data.objects[name].hide_render = density == 0
    level = route.lamp(s)
    for material in bpy.data.materials:
        for node in material.node_tree.nodes:
            if node.name.startswith("lamp"):
                node.outputs[0].default_value = level
    for light, watts in zip(lamps, (WIDE_BEAM, FAR_BEAM)):
        light.data.energy = watts * level
    eye, heading, lens, shift = route.camera(s, shot)
    aim(camera, (*eye, EYE), heading, 0)
    camera.data.lens, camera.data.shift_y = lens, shift
    ahead = route.at(s + 11, LANE) - eye
    ride = math.atan2(ahead[1], ahead[0])
    ride += 0.6 * math.remainder(heading - ride, 2 * math.pi)  # the light sits on the handlebar and follows the look
    lamp = eye + 0.45 * np.array([math.cos(ride), math.sin(ride)])
    for light, down in zip(lamps, (0.085, 0.055)):
        aim(light, (*lamp, 1.02), ride, down)


def corners_in_picture(camera, s, width, height_):
    """The four corners of each visible screen in pixels: top left, top right, bottom right, bottom left."""
    bpy.context.view_layer.update()
    projection = camera.calc_matrix_camera(bpy.context.evaluated_depsgraph_get(), x=width, y=height_)
    view = projection @ camera.matrix_world.inverted()
    found = {}
    for i, name in enumerate(SIGNS):
        if route.power(i, s) < 0.5:
            continue
        picture = bpy.data.objects[f"{name} picture"]
        points = [view @ (picture.matrix_world @ picture.data.vertices[k].co).to_4d() for k in (3, 2, 1, 0)]
        inside_front = [p.w > 0.05 for p in points]
        normal = picture.matrix_world.to_3x3() @ Vector((0, -1, 0))
        if not any(inside_front) or normal.dot(camera.matrix_world.translation - picture.matrix_world.translation) <= 0:
            continue
        flat = [((p.x / p.w + 1) / 2 * width, (1 - p.y / p.w) / 2 * height_) for p in points if p.w > 0.05]
        xs, ys = zip(*flat)
        if max(xs) < 0 or min(xs) > width or max(ys) < 0 or min(ys) > height_:
            continue
        if not all(inside_front):
            sys.exit(f"{name}: a corner is behind the camera while the screen is still visible. Turn the camera away earlier.")
        found[str(i)] = [round(v, 2) for xy in flat for v in xy]
    return found


def set_up(shot, width, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    devices = bpy.context.preferences.addons["cycles"].preferences
    devices.compute_device_type = "OPTIX"
    devices.refresh_devices()
    for device in devices.devices:
        device.use = device.type == "OPTIX"
    c = scene.cycles
    c.device, c.samples, c.adaptive_threshold = "GPU", samples, 0.015
    c.use_denoising, c.denoiser, c.denoising_prefilter = True, "OPTIX", "ACCURATE"
    c.max_bounces, c.glossy_bounces, c.diffuse_bounces, c.volume_bounces, c.transparent_max_bounces = 5, 3, 2, 0, 4
    c.sample_clamp_indirect = 4
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = width, round(width * shot.height / shot.width / 2) * 2, 100
    r.use_persistent_data = True
    r.image_settings.file_format = "PNG"
    r.image_settings.color_depth = "16"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.6

    tree_ = bpy.data.node_groups.new("glow", "CompositorNodeTree")
    tree_.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    layers, glare, out = (tree_.nodes.new(k) for k in ("CompositorNodeRLayers", "CompositorNodeGlare", "NodeGroupOutput"))
    for name, value in (("Type", "Bloom"), ("Quality", "High"), ("Threshold", 0.6), ("Strength", 0.35), ("Size", 0.55)):
        glare.inputs[name].default_value = value
    tree_.links.new(layers.outputs["Image"], glare.inputs["Image"])
    tree_.links.new(glare.outputs["Image"], out.inputs[0])
    scene.compositing_node_group = tree_
    return scene


def build(scene):
    camera = add("camera", bpy.data.cameras.new("camera"))
    camera.data.sensor_width, camera.data.sensor_fit = 36, "HORIZONTAL"
    camera.data.clip_end = 6000
    scene.camera = camera
    lamps = [spot("wide beam", WIDE_BEAM, 84, 1.0, (1.0, 0.93, 0.82)), spot("far beam", FAR_BEAM, 26, 1.0, (1.0, 0.95, 0.87))]
    scene.world = bpy.data.worlds.new("sky")
    materials.sky(scene.world, float(route.heading(route.stops[0])) - 0.32, float(route.heading(route.s[-1])) + 0.16)
    build_road(lamps[0])
    build_ground()
    build_grass()
    build_trees()
    build_posts(lamps[0])
    build_arrow_boards(lamps[0])
    build_wires()
    build_screens()
    build_far_lights()
    build_haze()
    return camera, lamps


def main():
    parser = argparse.ArgumentParser(description="Renders the frames of the night ride.")
    parser.add_argument("--out", type=pathlib.Path, required=True)
    parser.add_argument("--shot", choices=SHOTS, default="wide")
    parser.add_argument("--frames", help="first-last or first-last:step, all if left out")
    parser.add_argument("--width", type=int)
    parser.add_argument("--samples", type=int, default=128)
    parser.add_argument("--stop-file", type=pathlib.Path, help="rendering ends before the next frame when this file exists")
    args = parser.parse_args()

    shot = SHOTS[args.shot]
    places, _ = route.frames(shot)
    wanted = range(len(places))
    if args.frames:
        span, _, step = args.frames.partition(":")
        first, _, last = span.partition("-")
        wanted = range(int(first), int(last or first) + 1, int(step or 1))
    args.out.mkdir(parents=True, exist_ok=True)

    clock = time.perf_counter()
    scene = set_up(shot, args.width or shot.width, args.samples)
    camera, lamps = build(scene)
    print(f"scene built in {time.perf_counter() - clock:.0f} s", file=sys.stderr)
    corner_file = args.out / "corners.json"
    corners = json.loads(corner_file.read_text()) if corner_file.exists() else {}
    for frame in wanted:
        set_view(places[frame], shot, camera, lamps)
        corners[str(frame)] = corners_in_picture(camera, places[frame], scene.render.resolution_x, scene.render.resolution_y)
        corner_file.write_text(json.dumps(corners))
        picture = args.out / f"{frame:04d}.png"
        if picture.exists():
            continue
        if args.stop_file and args.stop_file.exists():
            sys.exit(f"stopped before frame {frame}: {args.stop_file} exists")
        clock = time.perf_counter()
        half_done = args.out / f"{frame:04d}.part.png"
        scene.render.filepath = str(half_done)
        bpy.ops.render.render(write_still=True)
        half_done.replace(picture)
        print(f"frame {frame}: {time.perf_counter() - clock:.1f} s", file=sys.stderr)


if __name__ == "__main__":
    main()