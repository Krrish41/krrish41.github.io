"""Materials of the ride, as shader nodes for Cycles."""
import math

import bpy


class Nodes:
    """Short way to write a node tree: each call adds one node and returns its output."""

    def __init__(self, tree):
        self.tree = tree
        tree.nodes.clear()

    def add(self, kind, out=0, settings=None, **inputs):
        node = self.tree.nodes.new(kind)
        for name, value in (settings or {}).items():
            setattr(node, name, value)
        for name, value in inputs.items():
            key = int(name[1:]) if name[0] == "i" and name[1:].isdigit() else name.replace("_", " ")
            socket = node.inputs[key]
            if isinstance(value, bpy.types.NodeSocket):
                self.tree.links.new(value, socket)
            else:
                socket.default_value = (*value, 1.0) if socket.type == "RGBA" and len(value) == 3 else value
        return node.outputs[out] if node.outputs else node

    def math(self, operation, a, b=0.0, c=0.0):
        return self.add("ShaderNodeMath", settings={"operation": operation}, i0=a, i1=b, i2=c)

    def ramp(self, value, low, high, to_low=0.0, to_high=1.0):
        """Soft step from to_low to to_high while value goes from low to high."""
        return self.add("ShaderNodeMapRange", settings={"interpolation_type": "SMOOTHSTEP"},
                        Value=value, i1=low, i2=high, i3=to_low, i4=to_high)

    def mix(self, factor, a, b):
        node = self.tree.nodes.new("ShaderNodeMix")
        node.data_type = "RGBA"
        for socket, value in ((node.inputs[0], factor), (node.inputs[6], a), (node.inputs[7], b)):
            if isinstance(value, bpy.types.NodeSocket):
                self.tree.links.new(value, socket)
            else:
                socket.default_value = value if socket.type == "VALUE" else (*value, 1.0)
        return node.outputs[2]

    def noise(self, vector, scale, detail=2.0, roughness=0.5, distortion=0.0):
        return self.add("ShaderNodeTexNoise", Vector=vector, Scale=scale, Detail=detail, Roughness=roughness, Distortion=distortion)

    def position(self):
        return self.add("ShaderNodeNewGeometry", out="Position")

    def attribute(self, name):
        return self.add("ShaderNodeAttribute", out="Factor", settings={"attribute_name": name})

    def mapping(self, vector, scale):
        return self.add("ShaderNodeMapping", Vector=vector, Scale=scale)

    def surface(self, shader):
        self.add("ShaderNodeOutputMaterial", Surface=shader)

    def glow_back(self, lamp, strength, closest=7.0):
        """What a reflector sends back to a rider whose lamp is close to the eyes: the light that arrives, so 1 / distance squared."""
        place = self.add("ShaderNodeTexCoord", out="Object", settings={"object": lamp})
        distance = self.add("ShaderNodeVectorMath", out="Value", settings={"operation": "LENGTH"}, i0=place)
        depth = self.math("MULTIPLY", self.add("ShaderNodeSeparateXYZ", out="Z", Vector=place), -1.0)
        beam = self.math("MULTIPLY", self.ramp(self.math("DIVIDE", depth, distance), 0.86, 0.985), self.add("ShaderNodeValue", settings={"name": "lamp"}))
        near = self.math("MAXIMUM", distance, closest)
        return self.math("DIVIDE", self.math("MULTIPLY", beam, strength), self.math("MULTIPLY", near, near))


def new(name):
    material = bpy.data.materials.new(name)
    return material, Nodes(material.node_tree)


def plain(name, color, roughness, metallic=0.0, shine=0.5):
    material, n = new(name)
    n.surface(n.add("ShaderNodeBsdfPrincipled", Base_Color=color, Roughness=roughness, Metallic=metallic, Specular_IOR_Level=shine))
    return material


def reflector(name, color, lamp, strength, closest):
    material, n = new(name)
    glow = n.glow_back(lamp, strength, closest)
    body = [0.12 * c for c in color]
    n.surface(n.add("ShaderNodeBsdfPrincipled", Base_Color=body, Roughness=1.0, Specular_IOR_Level=0.0, Emission_Color=color, Emission_Strength=glow))
    return material


def asphalt(lamp):
    material, n = new("asphalt")
    p, across, along = n.position(), n.attribute("across"), n.attribute("along")

    cells = n.add("ShaderNodeTexVoronoi", out="Distance", Vector=p, Scale=105.0)
    stones = n.math("SUBTRACT", 0.75, cells)
    shade = n.add("ShaderNodeSeparateColor", Color=n.add("ShaderNodeTexVoronoi", out="Color", Vector=p, Scale=105.0))
    sand = n.noise(p, 260.0, 2.0)
    patches = n.noise(p, 0.9, 4.0, 0.6)
    wear = n.noise(n.mapping(p, (1, 1, 1)), 14.0, 5.0, 0.7)

    # Water stands where the road is lowest: long shapes in broad noise, broken at the edge by the stones.
    low = n.math("ADD", n.noise(p, 0.42, 5.0, 0.52, 0.35), n.math("MULTIPLY", n.math("SUBTRACT", stones, 0.3), 0.035))
    water = n.ramp(low, 0.53, 0.565)
    damp = n.ramp(low, 0.38, 0.53)

    # Cracks that were filled with tar: smooth, black and a little shiny.
    wobble = n.add("ShaderNodeTexNoise", out="Color", Vector=p, Scale=0.9, Detail=3.0)
    wobble = n.add("ShaderNodeVectorMath", settings={"operation": "MULTIPLY"}, i0=wobble, i1=(1.6, 1.6, 0))
    bent = n.add("ShaderNodeVectorMath", settings={"operation": "ADD"}, i0=p, i1=wobble)
    crack = n.add("ShaderNodeTexVoronoi", out="Distance", settings={"feature": "DISTANCE_TO_EDGE"}, Vector=bent, Scale=0.23)
    seam = n.math("MULTIPLY", n.ramp(crack, 0.006, 0.010, 1.0, 0.0), n.ramp(n.noise(p, 0.13), 0.45, 0.55))

    side = n.math("ABSOLUTE", across)
    edge_line = n.math("COMPARE", side, 3.25, 0.06)
    dash = n.math("LESS_THAN", n.math("FRACT", n.math("DIVIDE", along, 9.0)), 0.34)
    paint = n.math("MAXIMUM", edge_line, n.math("MULTIPLY", n.math("LESS_THAN", side, 0.06), dash))
    paint = n.math("MULTIPLY", paint, n.ramp(wear, 0.36, 0.52))

    tar = n.mix(n.math("MULTIPLY", shade, n.ramp(stones, 0.2, 0.5)), (0.009, 0.009, 0.010), (0.070, 0.068, 0.066))
    tar = n.mix(n.ramp(patches, 0.35, 0.7), tar, (0.020, 0.020, 0.021))
    tar = n.mix(seam, tar, (0.004, 0.004, 0.004))
    color = n.mix(paint, n.mix(n.math("MULTIPLY", water, 0.7), tar, (0.006, 0.006, 0.007)), (0.42, 0.42, 0.40))

    rough = n.ramp(patches, 0.3, 0.75, 0.24, 0.42)
    rough = n.math("SUBTRACT", rough, n.math("MULTIPLY", damp, 0.10))
    rough = n.math("MULTIPLY_ADD", water, n.math("SUBTRACT", 0.06, rough), rough)

    rough = n.math("MULTIPLY", rough, n.math("SUBTRACT", 1.0, n.math("MULTIPLY", seam, 0.45)))

    dry = n.math("SUBTRACT", 1.0, n.math("MULTIPLY", water, 0.985))
    grain = n.add("ShaderNodeBump", Strength=n.math("MULTIPLY", dry, 0.8), Distance=0.004,
                  Height=n.math("ADD", stones, n.math("MULTIPLY", sand, 0.5)))
    ripples = n.add("ShaderNodeBump", Strength=0.30, Distance=0.006, Height=n.noise(p, 7.0, 2.0), Normal=grain)
    waves = n.add("ShaderNodeBump", Strength=0.45, Distance=0.02, Height=n.noise(p, 1.7, 3.0), Normal=ripples)
    n.surface(n.add("ShaderNodeBsdfPrincipled", Base_Color=color, Roughness=rough, IOR=1.4, Normal=waves,
                    Emission_Color=(1, 1, 0.95), Emission_Strength=n.math("MULTIPLY", paint, n.glow_back(lamp, 1.2))))
    return material


def ground():
    material, n = new("ground")
    p = n.position()
    broad, fine = n.noise(p, 0.6, 6.0, 0.6), n.noise(p, 22.0, 6.0, 0.7)
    color = n.mix(broad, (0.050, 0.043, 0.026), (0.046, 0.056, 0.022))
    color = n.mix(n.ramp(fine, 0.5, 0.75), color, (0.110, 0.096, 0.072))
    bump = n.add("ShaderNodeBump", Strength=0.9, Distance=0.05, Height=fine)
    n.surface(n.add("ShaderNodeBsdfPrincipled", Base_Color=color, Roughness=0.8, Normal=bump))
    return material


def leaves(name, dark, light):
    material, n = new(name)
    # Neighbours are alike, because soil and water change slowly from place to place.
    place = n.noise(n.add("ShaderNodeObjectInfo", out="Location"), 0.35, 3.0)
    own = n.add("ShaderNodeObjectInfo", out="Random")
    color = n.mix(n.math("MULTIPLY_ADD", own, 0.5, n.ramp(place, 0.3, 0.7, 0.0, 0.5)), dark, light)
    body = n.add("ShaderNodeBsdfPrincipled", Base_Color=color, Roughness=0.45)
    through = n.add("ShaderNodeBsdfTranslucent", Color=color)
    n.surface(n.add("ShaderNodeMixShader", i0=0.3, i1=body, i2=through))
    return material


def grass(name):
    """Dark at the foot, lighter towards the tip, some blades dry. Light shines through."""
    material, n = new(name)
    place = n.noise(n.add("ShaderNodeObjectInfo", out="Location"), 0.35, 3.0)
    own, up = n.attribute("own"), n.attribute("up")
    color = n.mix(n.math("MULTIPLY_ADD", own, 0.55, n.ramp(place, 0.3, 0.7, 0.0, 0.45)), (0.040, 0.064, 0.016), (0.125, 0.128, 0.042))
    dry = n.math("ADD", own, n.ramp(n.noise(n.position(), 0.55, 4.0, 0.6), 0.42, 0.66, -0.22, 0.34))  # whole patches are dry, and single blades everywhere
    color = n.mix(n.ramp(dry, 0.66, 0.98), color, (0.225, 0.172, 0.082))
    color = n.mix(n.ramp(up, 0.0, 0.75), (0.007, 0.009, 0.004), color)
    body = n.add("ShaderNodeBsdfPrincipled", Base_Color=color, Roughness=0.62, Specular_IOR_Level=0.2)
    through = n.add("ShaderNodeBsdfTranslucent", Color=color)
    n.surface(n.add("ShaderNodeMixShader", i0=0.38, i1=body, i2=through))
    return material


def screen(name, colors):
    """Black for the camera, because the page lays the recording over it. For everything else it shines in the colors of the recording."""
    height, width, _ = colors.shape
    image = bpy.data.images.new(name, width, height, float_buffer=True)
    image.colorspace_settings.name = "Linear Rec.709"
    pixels = [c for row in colors[::-1] for color in row for c in (*color, 1.0)]
    image.pixels.foreach_set(pixels)
    image.pack()
    material, n = new(name)
    picture = n.add("ShaderNodeTexImage", settings={"image": image, "extension": "EXTEND", "interpolation": "Cubic"},
                    Vector=n.add("ShaderNodeTexCoord", out="UV"))
    power = n.add("ShaderNodeValue", settings={"name": "power"})
    seen = n.math("MAXIMUM", n.add("ShaderNodeLightPath", out="Is Camera Ray"), n.add("ShaderNodeNewGeometry", out="Backfacing"))
    n.surface(n.add("ShaderNodeEmission", Color=picture, Strength=n.math("MULTIPLY", n.math("SUBTRACT", 1.0, seen), power)))
    return material


def light(name, color, strength):
    material, n = new(name)
    n.surface(n.add("ShaderNodeEmission", Color=color, Strength=strength))
    return material


def beam(lamp):
    """The lens of a good bicycle light keeps the road right in front of the wheel from getting too bright."""
    n = Nodes(lamp.node_tree)
    even = n.add("ShaderNodeLightFalloff", out="Quadratic", Strength=1.0, Smooth=120.0)
    n.add("ShaderNodeOutputLight", Surface=n.add("ShaderNodeEmission", Color=(1, 1, 1), Strength=even))


def dirty_white(name, color):
    """Painted plastic with splashed soil at the foot."""
    material, n = new(name)
    z = n.add("ShaderNodeSeparateXYZ", out="Z", Vector=n.add("ShaderNodeTexCoord", out="Object"))
    spots = n.noise(n.position(), 28.0, 6.0, 0.7)
    dirt = n.ramp(n.math("ADD", z, n.math("MULTIPLY", n.math("SUBTRACT", spots, 0.5), 0.75)), 0.02, 0.62, 0.92, 0.10)
    n.surface(n.add("ShaderNodeBsdfPrincipled", Base_Color=n.mix(dirt, color, (0.045, 0.036, 0.024)), Roughness=0.75, Specular_IOR_Level=0.25))
    return material


def haze(name):
    """Thin mist. Its density is the value "density", which changes during the ride."""
    material, n = new(name)
    density = n.add("ShaderNodeValue", settings={"name": "density"})
    n.add("ShaderNodeOutputMaterial", Volume=n.add("ShaderNodeVolumeScatter", Color=(0.86, 0.92, 1.0), Density=density, Anisotropy=0.55))
    return material


def sky(world, town, sun):
    """Night sky with the glow of a town behind the hills, and the morning that replaces it. `town` and `sun` are directions."""
    n = Nodes(world.node_tree)
    way = n.add("ShaderNodeTexCoord", out="Generated")
    xyz = n.tree.nodes.new("ShaderNodeSeparateXYZ")
    n.tree.links.new(way, xyz.inputs[0])
    up = n.math("MAXIMUM", xyz.outputs["Z"], 0.0)
    color = n.mix(n.ramp(up, 0.0, 0.42), (0.040, 0.070, 0.115), (0.0025, 0.0055, 0.017))
    toward = n.add("ShaderNodeVectorMath", out="Value", settings={"operation": "DOT_PRODUCT"}, i0=way, i1=(math.cos(town), math.sin(town), 0))
    glow = n.math("MULTIPLY", n.ramp(toward, 0.72, 1.0), n.ramp(up, 0.0, 0.24, 1.0, 0.0))
    color = n.mix(n.math("MULTIPLY", glow, 0.6), color, (0.150, 0.088, 0.050))
    # Clouds lie in one flat layer, so they get closer together towards the horizon.
    flat = n.math("ADD", up, 0.10)
    layer = n.add("ShaderNodeCombineXYZ", X=n.math("DIVIDE", xyz.outputs["X"], flat), Y=n.math("DIVIDE", xyz.outputs["Y"], flat), Z=0.0)
    cloud = n.ramp(n.noise(layer, 0.55, 7.0, 0.58, 0.4), 0.46, 0.72)
    color = n.mix(n.math("MULTIPLY", cloud, 0.75), color, (0.010, 0.014, 0.022))
    night = n.add("ShaderNodeVectorMath", settings={"operation": "SCALE"}, i0=color, Scale=1.28)

    day = n.mix(n.ramp(up, 0.0, 0.55), (0.60, 0.68, 0.82), (0.17, 0.29, 0.50))
    toward = n.add("ShaderNodeVectorMath", out="Value", settings={"operation": "DOT_PRODUCT"}, i0=way, i1=(math.cos(sun), math.sin(sun), 0))
    light_ = n.math("MULTIPLY", n.ramp(toward, 0.55, 1.0), n.ramp(up, 0.0, 0.30, 1.0, 0.0))
    day = n.mix(n.math("MULTIPLY", cloud, 0.5), day, (0.62, 0.56, 0.60))
    day = n.mix(n.math("MULTIPLY", light_, 0.85), day, (1.75, 0.98, 0.56))
    color = n.mix(n.add("ShaderNodeValue", settings={"name": "morning"}), night, day)
    n.add("ShaderNodeOutputWorld", Surface=n.add("ShaderNodeBackground", Color=color, Strength=1.0))