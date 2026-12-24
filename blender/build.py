"""HO HO HOLD: the North Pole village on a black-marble plinth (Blender 5.x, Cycles lightmap bake, glTF export).

Run:  blender -b -P build.py -- [--preview] [--samples N] [--res N] [--export-only]
Writes ../public/np/village.glb, ../public/np/lm_village.png, ../public/np/lm_plinth.png, ../public/np/layout.json

Blender space: metres, x east, y north, z up. layout.json is in three.js space (x, y=up, z=-north).
Static architecture is joined into two meshes (village, plinth), each with its own lightmap in UV0; surface detail
(snow sparkle, stone, timber, brick, marble) is added in three.js with world-space tiling, so the bake only carries light.
Props that move (bell, scale beam and pans, sleigh, cart, gift, figures) are exported as separate named objects, unbaked.
"""
import json
import math
import os
import random
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "np"))
FONT = os.path.normpath(os.path.join(HERE, "..", "..", "fonts", "InstrumentSerif-Regular.ttf"))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default):
    if name in ARGS:
        return type(default)(ARGS[ARGS.index(name) + 1])
    return default


PREVIEW = "--preview" in ARGS
EXPORT_ONLY = "--export-only" in ARGS
SAMPLES = arg("--samples", 160)
RES = arg("--res", 2048)
random.seed(11)
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene

# ----------------------------------------------------------------------------------------------------------- materials
MATS = {}


def mat(name, color, rough=0.5, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    MATS[name] = m
    return m


# albedos approximate what three.js paints on top, so bounce light carries the right colour
mat("M_snow", (0.82, 0.85, 0.90), 0.6)
mat("M_path", (0.36, 0.33, 0.30), 0.8)            # trodden snow over cobbles
mat("M_stone", (0.42, 0.38, 0.33), 0.75)          # grey-warm fieldstone
mat("M_plaster", (0.72, 0.66, 0.56), 0.8)         # warm lime plaster between timbers
mat("M_timber", (0.09, 0.055, 0.035), 0.55)       # dark oak frames
mat("M_brick", (0.30, 0.11, 0.07), 0.8)
mat("M_roof", (0.16, 0.10, 0.08), 0.7)            # roof edges under the snow (slate/shingle)
mat("M_rock", (0.20, 0.19, 0.18), 0.85)
mat("M_wood", (0.20, 0.12, 0.07), 0.6)            # decks, fences, conveyor
mat("M_iron", (0.035, 0.033, 0.032), 0.45, 0.8)
mat("M_brass", (0.80, 0.60, 0.30), 0.3, 1.0)
mat("M_marble", (0.028, 0.025, 0.022), 0.2)       # the plinth: black marble, gold veins in three.js
mat("M_needles", (0.03, 0.07, 0.045), 0.8)
mat("M_bark", (0.10, 0.07, 0.05), 0.9)
mat("M_win", (0.0, 0.0, 0.0), 1.0, 0, (1.0, 0.66, 0.34), 9.0)      # lit windows
mat("M_fire", (0.0, 0.0, 0.0), 1.0, 0, (1.0, 0.42, 0.12), 30.0)    # furnace mouth
mat("M_lamp", (0.0, 0.0, 0.0), 1.0, 0, (1.0, 0.78, 0.5), 25.0)
mat("M_cave", (0.0, 0.0, 0.0), 1.0, 0, (0.35, 0.9, 0.45), 3.0)     # Krampus' lantern, a cold green
# props (unbaked)
mat("P_red", (0.42, 0.02, 0.02), 0.4)
mat("P_fur", (0.85, 0.83, 0.80), 0.9)
mat("P_skin", (0.80, 0.55, 0.42), 0.55)
mat("P_green", (0.04, 0.16, 0.07), 0.5)
mat("P_black", (0.015, 0.014, 0.013), 0.5)
mat("P_horn", (0.30, 0.24, 0.17), 0.5)
mat("P_furdark", (0.10, 0.07, 0.05), 0.95)
mat("P_paper", (0.55, 0.05, 0.05), 0.45)
mat("P_ribbon", (0.80, 0.60, 0.30), 0.3, 1.0)
mat("P_coal", (0.02, 0.02, 0.02), 0.7)

PARTS = {"village": [], "plinth": [], "ground": []}
PROPS = []
LAYOUT = {"anchors": {}, "lamps": [], "windows": [], "plots": [], "doors": [], "pines": [], "obstacles": []}


def to3(p):
    """Blender (x, y, z) -> three.js [x, y, z]."""
    return [round(p[0], 3), round(p[2], 3), round(-p[1], 3)]


def anchor(name, p, yaw=None):
    a = {"p": to3(p)}
    if yaw is not None:
        a["yaw"] = round(yaw, 4)
    LAYOUT["anchors"][name] = a


SMOOTH = {"cyl", "sph", "tor", "pine_tier", "pine_snow"}


def finish(name, bm, material, group, M=None):
    if name in SMOOTH:
        for f in bm.faces:
            f.smooth = True
    if M is not None:
        bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if isinstance(material, str):
        me.materials.append(MATS[material])
    else:
        for m in material:
            me.materials.append(MATS[m])
    ob = bpy.data.objects.new(name, me)
    SC.collection.objects.link(ob)
    if group == "prop":
        PROPS.append(ob)
    elif group:
        PARTS[group].append(ob)
    return ob


def F(x, y, z=0.0, yaw=0.0):
    """A local frame: origin (x, y, z), rotated yaw about z. Local -y is the front."""
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, "Z")


def box(mat_, c, s, M=None, group="village", name="box", bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=s, verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES")
    return finish(name, bm, mat_, group, M)


def cyl(mat_, c, r, h, M=None, group="village", name="cyl", seg=24, r2=None, cap=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=(c[0], c[1], c[2] + h / 2), verts=bm.verts)
    return finish(name, bm, mat_, group, M)


def sphere(mat_, c, r, M=None, group="prop", name="sph", scale=(1, 1, 1), seg=20):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(8, seg // 2), radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    return finish(name, bm, mat_, group, M)


def torus(mat_, c, R, r, M=None, group="prop", name="tor", seg=32, rot=None):
    bm = bmesh.new()
    verts_ring = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        ring = []
        for j in range(10):
            b = 2 * math.pi * j / 10
            p = Vector(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
            ring.append(bm.verts.new(p))
        verts_ring.append(ring)
    for i in range(seg):
        for j in range(10):
            a, b = verts_ring[i][j], verts_ring[(i + 1) % seg][j]
            c2, d = verts_ring[(i + 1) % seg][(j + 1) % 10], verts_ring[i][(j + 1) % 10]
            bm.faces.new((a, b, c2, d))
    if rot is not None:
        bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    return finish(name, bm, mat_, group, M)


def prism(mat_, pts, z0, z1, M=None, group="village", name="prism"):
    """Extrude a 2D polygon (x, z) profile along y from z0..z1 (used for gables: pts in x/z, depth in y)."""
    bm = bmesh.new()
    a = [bm.verts.new((x, z0, z)) for x, z in pts]
    b = [bm.verts.new((x, z1, z)) for x, z in pts]
    n = len(pts)
    bm.faces.new(a[::-1])
    bm.faces.new(b)
    for i in range(n):
        bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(name, bm, mat_, group, M)


def slab(mat_, p0, p1, p2, p3, t, M=None, group="village", name="slab"):
    """A quad (p0..p3, counter-clockwise from above) thickened by t along its normal."""
    bm = bmesh.new()
    vs = [Vector(p) for p in (p0, p1, p2, p3)]
    n = (vs[1] - vs[0]).cross(vs[3] - vs[0]).normalized()
    top = [bm.verts.new(v) for v in vs]
    bot = [bm.verts.new(v - n * t) for v in vs]
    bm.faces.new(top)
    bm.faces.new(bot[::-1])
    for i in range(4):
        bm.faces.new((bot[i], bot[(i + 1) % 4], top[(i + 1) % 4], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(name, bm, mat_, group, M)


def text(mat_, s, M, size, depth=0.03, group="village", name="text"):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = s
    try:
        cu.font = bpy.data.fonts.load(FONT, check_existing=True)
    except Exception:
        pass
    cu.size = size
    cu.align_x = "CENTER"
    cu.extrude = depth / 2
    ob = bpy.data.objects.new(name, cu)
    SC.collection.objects.link(ob)
    ob.matrix_world = M @ Matrix.Rotation(math.pi / 2, 4, "X")
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    mw = ob.matrix_world.copy()
    bpy.data.objects.remove(ob)
    me.transform(mw)
    me.materials.clear()
    me.materials.append(MATS[mat_])
    o2 = bpy.data.objects.new(name, me)
    SC.collection.objects.link(o2)
    PROPS.append(o2) if group == "prop" else PARTS[group].append(o2)
    return o2


def point_light(p, power, color=(1.0, 0.72, 0.42), radius=0.15, name="pl"):
    li = bpy.data.lights.new(name, "POINT")
    li.energy = power
    li.color = color
    li.shadow_soft_size = radius
    o = bpy.data.objects.new(name, li)
    o.location = p
    SC.collection.objects.link(o)
    return o


# ----------------------------------------------------------------------------------------------------------- pieces
def window(M, x, z, w=0.9, h=1.3, light=True, front=-1.0, wall_t=0.0):
    """A lit window on a wall facing local -y (front=-1) at local x; frame in timber, warm pane."""
    y = front * (wall_t + 0.02)
    box("M_win", (x, y, z), (w, 0.04, h), M)
    box("M_timber", (x, y + front * 0.03, z), (w + 0.16, 0.06, 0.1), M)                    # mullion bar
    box("M_timber", (x, y + front * 0.03, z), (0.08, 0.06, h), M)
    for dz in (-h / 2 - 0.06, h / 2 + 0.06):
        box("M_timber", (x, y + front * 0.05, z + dz), (w + 0.3, 0.12, 0.12), M)
    box("M_snow", (x, y + front * 0.08, z - h / 2 - 0.01), (w + 0.34, 0.18, 0.06), M)       # snow on the sill
    for dx in (-w / 2 - 0.08, w / 2 + 0.08):
        box("M_timber", (x + dx, y + front * 0.04, z), (0.1, 0.08, h + 0.2), M)
    if light:
        wp = M @ Vector((x, y - front * 0.6, z))
        point_light(wp, 35, radius=0.3)
        LAYOUT["windows"].append(to3(M @ Vector((x, y + front * 0.03, z))))


def gable_roof(M, w, d, z0, rise, over=0.45, snow=True):
    """A gable roof over a w x d footprint (local x across, ridge along local y)."""
    hw, hd = w / 2 + over, d / 2 + over
    t = 0.22
    # two roof planes, ridge along y
    for s in (-1, 1):
        p0 = (s * hw, -hd, z0 - 0.15)
        p1 = (0, -hd, z0 + rise)
        p2 = (0, hd, z0 + rise)
        p3 = (s * hw, hd, z0 - 0.15)
        pts = (p0, p3, p2, p1) if s < 0 else (p0, p1, p2, p3)
        slab("M_roof", *pts, t, M)
        if snow:
            up = Vector((0, 0, 0.16))
            q = [Vector(p) + up for p in pts]
            # snow sits slightly back from the eave and is thicker toward the ridge
            slab("M_snow", *[tuple(v) for v in q], 0.16, M)
    # gable walls
    prism("M_plaster", [(-w / 2, z0), (w / 2, z0), (0, z0 + rise - 0.05)], -d / 2, d / 2, M)


def chimney(M, x, y, z0, h, smoke_name=None):
    box("M_stone", (x, y, z0 + h / 2), (0.7, 0.7, h), M)
    box("M_stone", (x, y, z0 + h + 0.08), (0.86, 0.86, 0.16), M)
    box("M_snow", (x, y, z0 + h + 0.2), (0.8, 0.8, 0.1), M)
    if smoke_name:
        anchor(smoke_name, M @ Vector((x, y, z0 + h + 0.3)))


def house(x, y, yaw, w, d, h, rise, name, wall="M_plaster", windows=2, door=True, chim=True, sign=None, floors=1):
    M = F(x, y, 0, yaw)
    box("M_stone", (0, 0, 0.35), (w + 0.2, d + 0.2, 0.7), M)                                     # stone plinth course
    box(wall, (0, 0, 0.7 + (h - 0.7) / 2), (w, d, h - 0.7), M)
    # timber frame: corner posts, sill and top plates, a mid rail
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("M_timber", (sx * (w / 2), sy * (d / 2), h / 2 + 0.35), (0.24, 0.24, h - 0.7), M)
    for z in (0.78, h - 0.08) + ((h * 0.55,) if floors > 1 else ()):
        box("M_timber", (0, -d / 2 - 0.02, z), (w + 0.1, 0.16, 0.16), M)
        box("M_timber", (0, d / 2 + 0.02, z), (w + 0.1, 0.16, 0.16), M)
        box("M_timber", (-w / 2 - 0.02, 0, z), (0.16, d + 0.1, 0.16), M)
        box("M_timber", (w / 2 + 0.02, 0, z), (0.16, d + 0.1, 0.16), M)
    gable_roof(M, w, d, h, rise)
    zs = [h * 0.45] if floors == 1 else [h * 0.32, h * 0.75]
    xs = [(i + 0.5) / windows * w - w / 2 for i in range(windows)]
    for z in zs:
        for wx in xs:
            if door and floors == 1 and abs(wx) < 0.9 and windows % 2 == 1:
                continue
            window(M, wx, z, front=-1, wall_t=d / 2)
            window(Matrix(M) @ Matrix.Rotation(math.pi, 4, "Z"), wx, z, light=False, front=-1, wall_t=d / 2)
    if door:
        box("M_timber", (0, -d / 2 - 0.05, 1.25), (1.3, 0.1, 2.3), M)
        box("M_wood", (0, -d / 2 - 0.08, 1.2), (1.1, 0.08, 2.1), M)
        box("M_snow", (0, -d / 2 - 0.4, 0.05), (1.6, 0.7, 0.1), M)
        lamp_bracket(M, 0.95, -d / 2, 2.4)
        wreath(M, 0, -d / 2 - 0.12, 2.05, r=0.26)
        anchor(name + "_door", M @ Vector((0, -d / 2 - 0.6, 0)), yaw)
    if chim:
        chimney(M, w * 0.28, d * 0.15, h + rise * 0.3, rise * 0.9 + 0.8, smoke_name=name + "_smoke")
    if sign:
        plate = M @ Matrix.Translation((0, -d / 2 - 0.14, h + 0.55))
        box("M_timber", (0, -d / 2 - 0.1, h + 0.6), (min(w * 0.8, len(sign) * 0.36 + 0.6), 0.08, 0.62), M)
        text("M_brass", sign, plate @ Matrix.Translation((0, -0.02, -0.18)), 0.42, group="village", name="sign_" + name)
    LAYOUT["obstacles"].append({"c": to3(M @ Vector((0, 0, 0))), "r": round(math.hypot(w, d) / 2 + 0.3, 2)})
    return M


def lamp_bracket(M, x, y, z):
    box("M_iron", (x, y - 0.25, z), (0.06, 0.5, 0.06), M)
    box("M_iron", (x, y - 0.48, z - 0.25), (0.22, 0.22, 0.3), M)
    box("M_lamp", (x, y - 0.48, z - 0.25), (0.15, 0.15, 0.22), M)
    p = M @ Vector((x, y - 0.48, z - 0.3))
    point_light(p, 40, radius=0.1)
    LAYOUT["lamps"].append(to3(p))


def street_lamp(x, y, group="village"):
    M = F(x, y)
    cyl("M_iron", (0, 0, 0), 0.16, 0.4, M, seg=12)
    cyl("M_iron", (0, 0, 0.4), 0.06, 3.0, M, seg=10)
    box("M_iron", (0, 0, 3.45), (0.42, 0.42, 0.08), M)
    box("M_lamp", (0, 0, 3.7), (0.3, 0.3, 0.42), M)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box("M_iron", (sx * 0.17, sy * 0.17, 3.7), (0.04, 0.04, 0.48), M)
    cyl("M_iron", (0, 0, 3.92), 0.3, 0.22, M, seg=4, r2=0.02)
    box("M_snow", (0, 0, 4.02), (0.28, 0.28, 0.05), M)
    point_light(M @ Vector((0, 0, 3.7)), 140, radius=0.12)
    LAYOUT["lamps"].append(to3((x, y, 3.7)))
    LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 0.4})


def pine(x, y, h, group="village", seed=0, needles="M_needles"):
    M = F(x, y, 0, seed * 1.7)
    cyl("M_bark", (0, 0, 0), h * 0.035, h * 0.3, M, seg=8)
    tiers = 9 if h > 10 else 6
    rnd = random.Random(int(seed * 1000) + int(h * 10))
    for i in range(tiers):
        f = i / tiers
        r = h * 0.34 * (1 - f * 0.82)
        z = h * (0.16 + f * 0.72)
        th = h * 0.26
        bm = bmesh.new()
        seg = 32 if h > 10 else 20
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg + i * 0.4
            tip = k % 2 == 0
            rr = r * ((0.92 + rnd.uniform(0, 0.16)) if tip else rnd.uniform(0.66, 0.78))
            ring.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z - ((0.1 + rnd.uniform(0, 0.05)) * h if tip else 0.045 * h))))
        top = bm.verts.new((0, 0, z + th))
        for k in range(seg):
            bm.faces.new((ring[k], ring[(k + 1) % seg], top))
        bm.faces.new(ring[::-1])
        finish("pine_tier", bm, needles, group, M)
        # snow load on the upper face of each tier
        bm = bmesh.new()
        ring2 = []
        for k in range(seg):
            a = 2 * math.pi * k / seg + i * 0.4
            rr = r * (0.78 if k % 2 == 0 else 0.55)
            ring2.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z - 0.02 * h + th * 0.18)))
        top2 = bm.verts.new((0, 0, z + th * 0.86))
        for k in range(seg):
            bm.faces.new((ring2[k], ring2[(k + 1) % seg], top2))
        finish("pine_snow", bm, "M_snow", group, M)


# ----------------------------------------------------------------------------------------------------------- the plinth
R = 26.0
def build_plinth():
    M = F(0, 0)
    cyl("M_marble", (0, 0, -3.4), R + 0.35, 3.15, M, group="plinth", seg=128)
    cyl("M_brass", (0, 0, -0.32), R + 0.42, 0.26, M, group="plinth", seg=128)                       # top band
    cyl("M_brass", (0, 0, -3.55), R + 0.6, 0.18, M, group="plinth", seg=128)                         # foot band
    cyl("M_marble", (0, 0, -3.95), R + 0.9, 0.4, M, group="plinth", seg=128)                         # foot
    # front plaque (south, facing the default camera)
    P = F(0, -(R + 0.36), -1.75)
    box("M_brass", (0, -0.02, 0), (7.4, 0.05, 1.6), P, group="plinth")
    box("M_marble", (0, -0.05, 0), (7.0, 0.03, 1.32), P, group="plinth")
    text("M_brass", "HO HO HOLD", P @ Matrix.Translation((0, -0.09, -0.34)), 0.95, depth=0.05, group="plinth", name="plaque")


def build_ground():
    """A snow disc with drifts; paths (a plaza ring and spokes) as their own material."""
    bm = bmesh.new()
    rings, seg = 56, 220
    verts = [[None] * seg for _ in range(rings + 1)]
    center = bm.verts.new((0, 0, 0))
    def h(x, y):
        r = math.hypot(x, y)
        n = (math.sin(x * 0.37 + y * 0.21) * math.cos(y * 0.29 - x * 0.12) + 0.5 * math.sin(x * 0.9 - y * 0.7)) * 0.12
        edge = max(0.0, r - (R - 3.0)) / 3.0
        drift = 0.35 * edge * (1.0 + 0.5 * math.sin(math.atan2(y, x) * 7))
        return n + drift + 0.05
    for i in range(1, rings + 1):
        r = R * (i / rings) ** 0.9
        for j in range(seg):
            a = 2 * math.pi * j / seg
            x, y = r * math.cos(a), r * math.sin(a)
            verts[i][j] = bm.verts.new((x, y, h(x, y) if i < rings else 0.0))
    for j in range(seg):
        bm.faces.new((center, verts[1][j], verts[1][(j + 1) % seg]))
    for i in range(1, rings):
        for j in range(seg):
            bm.faces.new((verts[i][j], verts[i + 1][j], verts[i + 1][(j + 1) % seg], verts[i][(j + 1) % seg]))
    # path classification: a plaza ring around the tree and spokes toward each building
    spokes = [math.radians(a) for a in (50, 90, 125, 160, 200, 240, 282, 325, 8)]
    for f in bm.faces:
        c = f.calc_center_median()
        r = math.hypot(c.x, c.y)
        a = math.atan2(c.y, c.x)
        on = 5.6 < r < 8.4
        for s in spokes:
            d = abs((a - s + math.pi) % (2 * math.pi) - math.pi) * r
            if 8 < r < 14.5 and d < 1.1:
                on = True
        f.material_index = 1 if on else 0
    finish("ground", bm, ["M_snow", "M_path"], "ground")


# ----------------------------------------------------------------------------------------------------------- buildings
def at(deg, r):
    a = math.radians(deg)
    return r * math.cos(a), r * math.sin(a)


def facing(x, y):
    """yaw so that local -y (the front) faces the tree at the origin."""
    return math.atan2(y, x) - math.pi / 2


def toy_factory():
    x, y = at(90, 16.5)
    yaw = facing(x, y)
    M = F(x, y, 0, yaw)
    w, d, h = 12.0, 7.0, 5.2
    box("M_brick", (0, 0, h / 2), (w, d, h), M)
    box("M_stone", (0, 0, 0.3), (w + 0.25, d + 0.25, 0.6), M)
    # sawtooth roof: four teeth with lit north glazing
    n = 4
    for i in range(n):
        x0 = -w / 2 + i * w / n
        slab("M_roof", (x0, -d / 2 - 0.3, h), (x0 + w / n, -d / 2 - 0.3, h + 1.7), (x0 + w / n, d / 2 + 0.3, h + 1.7), (x0, d / 2 + 0.3, h), 0.2, M)
        slab("M_snow", (x0 + 0.1, -d / 2 - 0.2, h + 0.2), (x0 + w / n - 0.15, -d / 2 - 0.2, h + 1.78), (x0 + w / n - 0.15, d / 2 + 0.2, h + 1.78), (x0 + 0.1, d / 2 + 0.2, h + 0.2), 0.14, M)
        box("M_win", (x0 + w / n - 0.02, 0, h + 0.85), (0.06, d * 0.9, 1.5), M)
        prism("M_brick", [(x0, h), (x0 + w / n, h), (x0 + w / n, h + 1.7)], -d / 2, -d / 2 + 0.01, M)
        prism("M_brick", [(x0, h), (x0 + w / n, h), (x0 + w / n, h + 1.7)], d / 2 - 0.01, d / 2, M)
    for wx in (-4.5, -2.5, 2.5, 4.5):
        for z in (1.6, 3.7):
            window(M, wx, z, w=1.1, h=1.4, wall_t=d / 2)
    # big loading door where the conveyor leaves the factory
    box("M_win", (0, -d / 2 - 0.02, 1.7), (2.8, 0.05, 3.0), M)
    box("M_iron", (0, -d / 2 - 0.1, 3.35), (3.4, 0.2, 0.3), M)
    chimney(M, -4.6, 2.0, h, 4.5, smoke_name="factory_smoke")
    chimney(M, 4.6, 2.0, h, 3.6, smoke_name="factory_smoke2")
    # sign
    box("M_timber", (0, -d / 2 - 0.1, h + 0.35), (6.2, 0.08, 0.66), M)
    text("M_brass", "TOY FACTORY", M @ Matrix.Translation((0, -d / 2 - 0.16, h + 0.17)), 0.46, name="sign_factory")
    # conveyor: from the door 6 m toward the tree, on iron legs
    L = 6.5
    box("M_iron", (0, -d / 2 - L / 2, 1.0), (1.4, L, 0.12), M)
    box("M_wood", (0, -d / 2 - L / 2, 1.08), (1.2, L, 0.05), M)
    for i in range(5):
        yy = -d / 2 - 0.6 - i * (L - 1.2) / 4
        for sx in (-0.6, 0.6):
            box("M_iron", (sx, yy, 0.5), (0.1, 0.1, 1.0), M)
    for sx in (-0.72, 0.72):
        box("M_brass", (sx, -d / 2 - L / 2, 1.2), (0.06, L, 0.08), M)
    anchor("conveyor_start", M @ Vector((0, -d / 2 + 0.2, 1.12)), yaw)
    anchor("conveyor_end", M @ Vector((0, -d / 2 - L + 0.3, 1.12)), yaw)
    anchor("factory", M @ Vector((0, 0, h + 2)), yaw)
    LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 6.6})


def furnace():
    x, y = at(50, 14.5)
    yaw = facing(x, y)
    M = F(x, y, 0, yaw)
    w, d, h = 6.4, 6.0, 4.6
    box("M_brick", (0, 0, h / 2), (w, d, h), M)
    box("M_stone", (0, 0, 0.35), (w + 0.3, d + 0.3, 0.7), M)
    gable_roof(M, w, d, h, 1.8)
    # the stack: tall, round, banded in iron
    cyl("M_brick", (1.4, 1.2, 0), 1.0, 14.0, M, seg=24, r2=0.78)
    for z in (4.0, 7.5, 11.0, 13.6):
        cyl("M_iron", (1.4, 1.2, z), 1.08 - z * 0.017, 0.25, M, seg=24)
    anchor("furnace_smoke", M @ Vector((1.4, 1.2, 14.3)), yaw)
    # the mouth: an arched opening with a fire bed, faced in heavy stone
    box("M_stone", (0, -d / 2 - 0.25, 1.4), (3.4, 0.5, 2.8), M)
    box("M_fire", (0, -d / 2 - 0.52, 1.05), (1.8, 0.05, 1.5), M)
    cyl("M_fire", (0, -d / 2 - 0.5, 1.8), 0.9, 0.05, M @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Translation((0, 0, 0)), seg=24) if False else None
    box("M_iron", (0, -d / 2 - 0.6, 0.3), (2.4, 0.4, 0.15), M)
    for sx in (-1.1, 1.1):
        box("M_iron", (sx, -d / 2 - 0.55, 1.05), (0.14, 0.12, 1.7), M)
    point_light(M @ Vector((0, -d / 2 - 1.4, 1.2)), 900, color=(1.0, 0.45, 0.15), radius=0.8)
    anchor("furnace_mouth", M @ Vector((0, -d / 2 - 0.55, 0.9)), yaw)
    # rails from the plaza into the mouth (the mine cart runs here)
    for sx in (-0.45, 0.45):
        box("M_iron", (sx, -d / 2 - 3.6, 0.08), (0.08, 6.4, 0.08), M)
    for i in range(10):
        box("M_wood", (0, -d / 2 - 0.8 - i * 0.62, 0.04), (1.3, 0.2, 0.06), M)
    anchor("cart_start", M @ Vector((0, -d / 2 - 6.6, 0.12)), yaw)
    anchor("cart_end", M @ Vector((0, -d / 2 - 0.9, 0.12)), yaw)
    box("M_timber", (0, -d / 2 - 0.12, h + 0.25), (3.6, 0.08, 0.6), M)
    text("M_brass", "THE FURNACE", M @ Matrix.Translation((0, -d / 2 - 0.18, h + 0.08)), 0.42, name="sign_furnace")
    # coal heap beside the mouth
    for i in range(14):
        sphere("M_iron", (2.4 + random.uniform(-0.6, 0.6), -d / 2 - 0.9 + random.uniform(-0.6, 0.6), random.uniform(0.1, 0.35)), random.uniform(0.18, 0.35), M, group="village", seg=8)
    LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 4.6})


def sleigh_port():
    x, y = at(160, 16.0)
    yaw = facing(x, y)
    M = F(x, y, 0, yaw)
    # a raised timber deck with a ramp pointing out over the plinth edge
    box("M_wood", (0, 0, 1.6), (6.5, 9.0, 0.3), M)
    box("M_snow", (0, 0, 1.8), (6.3, 8.8, 0.1), M)
    for sx in (-3.0, 3.0):
        for sy in (-4.2, -1.4, 1.4, 4.2):
            box("M_timber", (sx, sy, 0.8), (0.3, 0.3, 1.6), M)
        box("M_timber", (sx, 0, 2.5), (0.12, 9.0, 0.12), M)
        for sy in (-4.2, -2.1, 0, 2.1, 4.2):
            box("M_timber", (sx, sy, 2.1), (0.1, 0.1, 0.9), M)
    # steps down to the plaza
    for i in range(6):
        box("M_wood", (0, -4.5 - i * 0.4, 1.5 - i * 0.27), (2.0, 0.4, 0.12), M)
    # launch ramp: rises outward
    slab("M_wood", (-1.6, 4.5, 1.75), (1.6, 4.5, 1.75), (1.6, 9.5, 3.0), (-1.6, 9.5, 3.0), 0.2, M)
    for sx in (-1.3, 1.3):
        box("M_brass", (sx, 7.0, 2.4), (0.06, 5.0, 0.06), M, name="ramp_rail") if False else None
    for sy in (-4.0, 4.0):
        street_lamp(*(M @ Vector((3.4, sy, 0)))[:2])
    anchor("sleigh_pad", M @ Vector((0, 0, 1.86)), yaw)
    anchor("sleigh_launch", M @ Vector((0, 9.5, 3.1)), yaw)
    box("M_timber", (0, -4.4, 3.2), (3.4, 0.08, 0.6), M)
    for sx in (-1.6, 1.6):
        box("M_timber", (sx, -4.4, 2.4), (0.16, 0.16, 1.7), M)
    text("M_brass", "SLEIGH PORT", M @ Matrix.Translation((0, -4.46, 3.02)), 0.4, name="sign_sleigh")
    LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 5.2})


def krampus_cave():
    x, y = at(200, 20.0)
    yaw = facing(x, y)
    M = F(x, y, 0, yaw)
    # a rock mound built from overlapping squashed boulders, a dark mouth facing the square
    random.seed(4)
    for i in range(26):
        a = random.uniform(0, 2 * math.pi)
        r = random.uniform(0.5, 4.2)
        px, py = r * math.cos(a), r * math.sin(a) + 1.5
        if py < -0.8 and abs(px) < 1.6:
            continue
        s = random.uniform(1.4, 2.8)
        sphere("M_rock", (px, py, random.uniform(0.2, 1.8)), s, M, group="village", scale=(1.0, 0.9, 0.75), seg=10)
    for i in range(8):
        a = random.uniform(0, 2 * math.pi)
        sphere("M_snow", (2.2 * math.cos(a), 2.2 * math.sin(a) + 1.6, 3.2 + random.uniform(-0.3, 0.4)), random.uniform(1.0, 1.7), M, group="village", scale=(1.2, 1.1, 0.35), seg=10)
    box("M_cave", (0, -0.2, 1.3), (1.9, 0.1, 2.4), M)                                  # the dark green glow deep inside
    point_light(M @ Vector((0, -1.0, 1.3)), 60, color=(0.35, 0.95, 0.5), radius=0.5)
    anchor("cave_mouth", M @ Vector((0, -1.6, 0.0)), yaw)
    # a crooked sign on a post
    box("M_timber", (2.3, -2.6, 0.9), (0.14, 0.14, 1.8), M)
    box("M_timber", (2.3, -2.68, 1.7), (2.4, 0.08, 0.5), M @ Matrix.Rotation(0.0, 4, "Y"))
    text("M_brass", "KRAMPUS", M @ Matrix.Translation((2.3, -2.74, 1.56)), 0.36, name="sign_krampus")
    LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 4.6})


def workshop_and_scale():
    x, y = at(8, 17.5)
    yaw = facing(x, y)
    house(x, y, yaw, 7.0, 5.0, 4.2, 2.6, "workshop", windows=3, sign="ELF WORKSHOP", floors=1)
    # the giant brass scale on a stone base in front: beam and pans are props (they tilt)
    sx, sy = at(8, 11.4)
    M = F(sx, sy, 0, facing(sx, sy))
    cyl("M_stone", (0, 0, 0), 1.3, 0.5, M, seg=24)
    cyl("M_brass", (0, 0, 0.5), 0.95, 0.12, M, seg=24)
    cyl("M_brass", (0, 0, 0.6), 0.14, 3.4, M, seg=16)
    sphere("M_brass", (0, 0, 4.05), 0.2, M, group="village", seg=16)
    anchor("scale_pivot", M @ Vector((0, 0, 3.9)), facing(sx, sy))
    LAYOUT["obstacles"].append({"c": to3((sx, sy, 0)), "r": 1.5})


def post_office():
    x, y = at(325, 16.0)
    yaw = facing(x, y)
    M = house(x, y, yaw, 6.0, 5.0, 5.6, 2.4, "post", windows=3, sign="POST OFFICE", floors=2)
    # a clock on the gable and a red-iron pillar box by the door
    cyl("M_brass", (0, -2.62, 7.0), 0.55, 0.1, M @ Matrix.Translation((0, 0, 0)), seg=32)
    box("M_iron", (1.6, -3.2, 0.7), (0.6, 0.6, 1.4), M)
    anchor("mailbox", M @ Vector((1.6, -3.2, 1.5)), yaw)


def bell_tower():
    x, y = at(125, 17.5)
    yaw = facing(x, y)
    M = F(x, y, 0, yaw)
    s = 3.2
    box("M_stone", (0, 0, 4.0), (s, s, 8.0), M)
    for z in (2.8, 5.6):
        window(M, 0, z, w=0.7, h=1.2, wall_t=s / 2)
    # open belfry on four posts
    for px in (-1, 1):
        for py in (-1, 1):
            box("M_stone", (px * (s / 2 - 0.3), py * (s / 2 - 0.3), 9.6), (0.6, 0.6, 3.2), M)
    box("M_stone", (0, 0, 8.1), (s + 0.3, s + 0.3, 0.3), M)
    box("M_stone", (0, 0, 11.3), (s + 0.4, s + 0.4, 0.4), M)
    cyl("M_roof", (0, 0, 11.5), s * 0.85, 4.2, M, seg=4, r2=0.05)
    cyl("M_snow", (0, 0, 11.62), s * 0.8, 3.6, M, seg=4, r2=0.04)
    sphere("M_brass", (0, 0, 15.8), 0.22, M, group="village", seg=12)
    anchor("bell", M @ Vector((0, 0, 10.6)), yaw)
    box("M_timber", (0, -s / 2 - 0.1, 1.2), (1.2, 0.1, 2.2), M)
    anchor("bell_door", M @ Vector((0, -s / 2 - 0.8, 0)), yaw)
    LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 2.4})


def advent_wall():
    """An arcade of eight doors, Dec 18 to Dec 25: door panels are props (they open), arches and numbers baked."""
    x, y = at(282, 15.5)
    yaw = facing(x, y) + math.pi
    M = F(x, y, 0, yaw)
    n, pitch = 8, 1.35
    W = n * pitch + 0.6
    box("M_stone", (0, 0.5, 1.6), (W, 1.0, 3.2), M)
    box("M_stone", (0, 0.4, 3.35), (W + 0.3, 1.2, 0.3), M)
    box("M_snow", (0, 0.4, 3.55), (W + 0.2, 1.1, 0.12), M)
    for i in range(n):
        dx = -W / 2 + 0.3 + pitch * (i + 0.5)
        box("M_win", (dx, -0.01, 1.2), (0.9, 0.04, 1.9), M)            # warm light behind every door
        box("M_brass", (dx, -0.06, 2.45), (1.08, 0.08, 0.08), M)
        text("M_brass", str(18 + i), M @ Matrix.Translation((dx, -0.08, 2.62)), 0.36, name="advent_num")
        LAYOUT["doors"].append({"p": to3(M @ Vector((dx, -0.05, 1.2))), "yaw": round(yaw, 4), "day": 18 + i})
    anchor("advent", M @ Vector((0, -1.0, 0)), yaw)
    LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 5.8})


def holder_hill():
    """A snowy terrace stepping up toward the rim; plots on it get one lit cottage per SACK holder (three.js)."""
    x, y = at(240, 17.0)
    yaw = facing(x, y)
    M = F(x, y, 0, yaw)
    for k, (dy, z) in enumerate(((-1.0, 0.35), (1.6, 0.85), (4.0, 1.4))):
        box("M_stone", (0, dy, z / 2), (9.5 - k * 1.2, 2.8, z), M)
        box("M_snow", (0, dy, z + 0.05), (9.4 - k * 1.2, 2.7, 0.12), M)
    random.seed(9)
    for k, (dy, z) in enumerate(((-1.0, 0.35), (1.6, 0.85), (4.0, 1.4))):
        cols = 5 - k
        for c in range(cols):
            dx = (c - (cols - 1) / 2) * 1.75
            LAYOUT["plots"].append({"p": to3(M @ Vector((dx, dy, z + 0.1))), "yaw": round(yaw, 4)})
    anchor("hill", M @ Vector((0, 1.5, 2.0)), yaw)
    LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 5.0})


def giant_tree():
    pine(0, 0, 14.0, seed=3)
    # a brass collar and a low stone ring around the trunk, where presents pile up
    cyl("M_stone", (0, 0, 0), 3.4, 0.4, F(0, 0), seg=48)
    cyl("M_snow", (0, 0, 0.4), 3.3, 0.06, F(0, 0), seg=48)
    cyl("M_brass", (0, 0, 0.38), 3.45, 0.06, F(0, 0), seg=48)
    sphere("M_brass", (0, 0, 14.25), 0.42, F(0, 0), group="village", seg=16)
    anchor("tree", (0, 0, 0))
    anchor("tree_top", (0, 0, 14.3))
    point_light((0, 0, 2.5), 300, color=(1.0, 0.75, 0.45), radius=2.0)
    LAYOUT["obstacles"].append({"c": [0, 0, 0], "r": 3.6})


def scatter():
    # street lamps around the plaza ring
    for a in range(0, 360, 40):
        x, y = at(a + 20, 9.2)
        street_lamp(x, y)
    # a fence of rails just inside the rim, broken where the sleigh ramp leaves
    for i in range(96):
        a = 2 * math.pi * i / 96
        deg = math.degrees(a) % 360
        if 153 < deg < 167:
            continue
        x, y = (R - 0.9) * math.cos(a), (R - 0.9) * math.sin(a)
        box("M_wood", (x, y, 0.55), (0.12, 0.12, 1.1), group="village")
        a2 = a + 2 * math.pi / 96
        mx, my = (R - 0.9) * math.cos((a + a2) / 2), (R - 0.9) * math.sin((a + a2) / 2)
        L = 2 * (R - 0.9) * math.sin(math.pi / 96)
        box("M_wood", (0, 0, 0.85), (L, 0.07, 0.1), F(mx, my, 0, (a + a2) / 2 + math.pi / 2), group="village")
        box("M_snow", (0, 0, 0.93), (L, 0.09, 0.05), F(mx, my, 0, (a + a2) / 2 + math.pi / 2), group="village")
    # pines along the rim between buildings (baked so they cast real shadows)
    random.seed(21)
    taken = [50, 90, 125, 160, 200, 240, 282, 325, 8, 28, 70, 107, 142, 181, 222, 262, 300, 343]
    for i in range(60):
        deg = random.uniform(0, 360)
        if min(abs((deg - t + 180) % 360 - 180) for t in taken) < 9:
            continue
        r = random.uniform(21.5, 24.3)
        x, y = at(deg, r)
        h = random.uniform(4.5, 8.0)
        pine(x, y, h, seed=i)
        LAYOUT["pines"].append({"p": to3((x, y, 0)), "h": round(h, 2)})
        LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 1.6})


# ----------------------------------------------------------------------------------------------------------- props (unbaked, animated in three.js)
def prop_join(name, objs):
    for o in SC.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
        PROPS.remove(o)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    PROPS.append(ob)
    return ob


def collect(fn):
    before = len(PROPS)
    fn()
    return PROPS[before:]


def props():
    # bell (origin at its pivot)
    def bell():
        cyl("M_brass", (0, 0, -1.2), 0.85, 1.1, None, group="prop", seg=32, r2=0.45)
        cyl("M_brass", (0, 0, -0.1), 0.45, 0.1, None, group="prop", seg=32, r2=0.3)
        torus("M_brass", (0, 0, -1.2), 0.85, 0.07, None, seg=32)
        box("M_iron", (0, 0, 0.05), (1.4, 0.16, 0.16), None, group="prop")
        sphere("M_iron", (0, 0, -1.25), 0.14, None, seg=12)
    prop_join("prop_bell", collect(bell))

    # scale beam with two pans hanging from its ends (origin at the pivot; pans are separate so they stay level)
    def beam():
        box("M_brass", (0, 0, 0), (5.2, 0.14, 0.2), None, group="prop", bevel=0.02)
        sphere("M_brass", (0, 0, 0), 0.24, None, seg=16)
        for s in (-1, 1):
            sphere("M_brass", (s * 2.6, 0, 0), 0.12, None, seg=12)
    prop_join("prop_beam", collect(beam))
    for side in ("l", "r"):
        def pan():
            for a in range(3):
                ang = a * 2 * math.pi / 3
                box("M_brass", (0.45 * math.cos(ang) / 2, 0.45 * math.sin(ang) / 2, -0.8), (0.025, 0.025, 1.6), None, group="prop")
            cyl("M_brass", (0, 0, -1.72), 0.75, 0.12, None, group="prop", seg=32, r2=0.6)
        prop_join("prop_pan_" + side, collect(pan))

    # sleigh: runners, curved body, brass trim (origin on the ground, faces -y)
    def sleigh():
        for s in (-0.6, 0.6):
            box("M_brass", (s, 0, 0.06), (0.07, 3.0, 0.07), None, group="prop")
            torus("M_brass", (s, -1.55, 0.36), 0.32, 0.04, None, seg=16, rot=Matrix.Rotation(math.pi / 2, 4, "Y"))
            for yy in (-0.8, 0.0, 0.8):
                box("M_iron", (s, yy, 0.25), (0.05, 0.05, 0.4), None, group="prop")
        box("P_red", (0, 0.1, 0.75), (1.5, 2.2, 0.7), None, group="prop", bevel=0.08)
        box("P_red", (0, 1.05, 1.25), (1.5, 0.35, 0.9), None, group="prop", bevel=0.08)
        box("P_red", (0, -0.85, 1.0), (1.5, 0.3, 0.55), None, group="prop", bevel=0.06)
        box("M_brass", (0, 0.1, 1.12), (1.56, 2.26, 0.05), None, group="prop")
        box("P_black", (0, 0.4, 1.12), (1.3, 1.1, 0.12), None, group="prop")
    prop_join("prop_sleigh", collect(sleigh))


    # mine cart (origin on the rails)
    def cart():
        for s in (-0.45, 0.45):
            for yy in (-0.45, 0.45):
                cyl("M_iron", (s, yy, 0.0), 0.18, 0.08, Matrix.Translation((0, 0, 0.18)) @ Matrix.Rotation(math.pi / 2, 4, "Y") @ Matrix.Translation((0, 0, -0.04)), group="prop", seg=16)
        box("M_iron", (0, 0, 0.62), (1.05, 1.35, 0.7), None, group="prop", bevel=0.04)
        box("M_brass", (0, 0, 0.98), (1.1, 1.4, 0.06), None, group="prop")
        box("P_coal", (0, 0, 0.92), (0.95, 1.25, 0.12), None, group="prop")
    prop_join("prop_cart", collect(cart))

    # gift box with ribbon (1 m cube, origin at its base centre)
    def gift():
        box("P_paper", (0, 0, 0.5), (1, 1, 1), None, group="prop", bevel=0.015)
        box("P_ribbon", (0, 0, 0.5), (1.02, 0.14, 1.02), None, group="prop")
        box("P_ribbon", (0, 0, 0.5), (0.14, 1.02, 1.02), None, group="prop")
        torus("P_ribbon", (0.12, 0, 1.08), 0.14, 0.035, None, seg=16, rot=Matrix.Rotation(math.pi / 2, 4, "X"))
        torus("P_ribbon", (-0.12, 0, 1.08), 0.14, 0.035, None, seg=16, rot=Matrix.Rotation(math.pi / 2, 4, "X"))
    prop_join("prop_gift", collect(gift))



exec(open(os.path.join(HERE, "town.py"), encoding="utf8").read())

# ----------------------------------------------------------------------------------------------------------- build
t0 = time.time()
build_plinth()
build_ground()
giant_tree()
toy_factory()
furnace()
sleigh_port()
krampus_cave()
workshop_and_scale()
post_office()
bell_tower()
advent_wall()
holder_hill()
scatter()
townhouses()
town_decor()
props()
cast()
print("modelled in", round(time.time() - t0, 1), "s;", {k: len(v) for k, v in PARTS.items()}, "props", len(PROPS), flush=True)

# sky, moon
world = bpy.data.worlds.new("night")
SC.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.010, 0.016, 0.034, 1)
bg.inputs["Strength"].default_value = 3.0
moon = bpy.data.lights.new("moon", "SUN")
moon.energy = 0.22
moon.color = (0.62, 0.72, 1.0)
moon.angle = math.radians(9)
mo = bpy.data.objects.new("moon", moon)
mo.rotation_euler = (math.radians(38), 0, math.radians(-35))
SC.collection.objects.link(mo)
# aurora fill from the north, a broad soft green-teal area light high over the rim
au = bpy.data.lights.new("aurora", "AREA")
au.energy = 2500
au.size = 30
au.color = (0.45, 1.0, 0.75)
ao = bpy.data.objects.new("aurora", au)
ao.location = (0, 40, 30)
ao.rotation_euler = (math.radians(-55), 0, 0)
SC.collection.objects.link(ao)


def join(name, objs):
    for o in SC.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


GROUPS = {k: join(k, v) for k, v in PARTS.items()}
with open(os.path.join(OUT, "layout.json"), "w") as f:
    json.dump(LAYOUT, f, indent=1)

if PREVIEW:
    SC.render.engine = "BLENDER_EEVEE"
    SC.render.resolution_x, SC.render.resolution_y = 1280, 720
    SC.view_settings.view_transform = "AgX"
    cam = bpy.data.cameras.new("cam")
    cam.lens = 30
    co = bpy.data.objects.new("cam", cam)
    SC.collection.objects.link(co)
    SC.camera = co
    pv = os.path.join(HERE, "preview")
    os.makedirs(pv, exist_ok=True)
    for k, (p, t) in {"hero": ((0, -52, 30), (0, 0, 2)), "ne": ((30, -10, 12), (8, 8, 3)), "nw": ((-30, -6, 10), (-10, 6, 2))}.items():
        co.location = p
        co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
        SC.render.filepath = os.path.join(pv, k + ".jpg")
        SC.render.image_settings.file_format = "JPEG"
        bpy.ops.render.render(write_still=True)
    sys.exit(0)

# ----------------------------------------------------------------------------------------------------------- bake
SC.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for dev in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = dev
        prefs.get_devices()
        if any(d.type == dev for d in prefs.devices):
            break
    except TypeError:
        continue
for d in prefs.devices:
    d.use = d.type != "CPU"
SC.cycles.device = "GPU"
SC.cycles.samples = SAMPLES
SC.cycles.use_denoising = False
SC.cycles.max_bounces = 6
SC.cycles.diffuse_bounces = 4
SC.render.bake.margin = 8
print("bake device:", prefs.compute_device_type, [d.name for d in prefs.devices if d.use], flush=True)


def uv_unwrap(ob):
    for o in SC.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=1.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(rotate=True, margin=0.001)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(name, ob, res):
    img = bpy.data.images.new("LM_" + name, res, res, float_buffer=True, alpha=False)
    for m in ob.data.materials:
        nt = m.node_tree
        n = nt.nodes.get("BAKE") or nt.nodes.new("ShaderNodeTexImage")
        n.name = "BAKE"
        n.image = img
        for x in nt.nodes:
            x.select = False
        n.select = True
        nt.nodes.active = n
    for o in SC.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=8, use_clear=True)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(res, res, 4)[:, :, :3]
    lum = px.mean(axis=2) + 1e-4
    acc = np.zeros_like(px)
    wsum = np.zeros_like(lum)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            sh = np.roll(np.roll(px, dy, 0), dx, 1)
            ls = np.roll(np.roll(lum, dy, 0), dx, 1)
            w = np.exp(-((ls - lum) / (0.22 * lum + 0.01)) ** 2) * math.exp(-(dx * dx + dy * dy) / (2 * 1.6 ** 2))
            acc += sh * w[:, :, None]
            wsum += w
    px = acc / wsum[:, :, None]
    scale = float(np.percentile(px, 99.6)) * 1.15 + 1e-6
    enc = np.clip(px / scale, 0, 1) ** (1 / 2.2)
    out = np.ones((res, res, 4), dtype=np.float32)
    out[:, :, :3] = np.clip(enc + (np.random.rand(*enc.shape).astype(np.float32) - 0.5) / 255.0, 0, 1)
    png = bpy.data.images.new("PNG_" + name, res, res, alpha=False)
    png.pixels = out.ravel()
    png.filepath_raw = os.path.join(OUT, "lm_" + name + ".png")
    png.file_format = "PNG"
    png.save()
    return scale


for ob in GROUPS.values():
    uv_unwrap(ob)
scales = {}
if not EXPORT_ONLY:
    for name, ob in GROUPS.items():
        t = time.time()
        scales[name] = bake(name, ob, RES * 2 if name == "village" else RES)
        print("baked", name, round(time.time() - t, 1), "s scale", scales[name], flush=True)
    # day: a low winter sun and a bright sky; lamps and hearths off, windows only a little lit
    bg.inputs["Color"].default_value = (0.42, 0.55, 0.78, 1)
    bg.inputs["Strength"].default_value = 1.6
    moon.energy = 3.2
    moon.color = (1.0, 0.9, 0.78)
    moon.angle = math.radians(3)
    mo.rotation_euler = (math.radians(62), 0, math.radians(35))
    au.energy = 0
    for o in SC.objects:
        if o.type == "LIGHT" and o.data.type == "POINT":
            o.hide_render = True
    for nm, k in (("M_win", 0.08), ("M_lamp", 0.0), ("M_bulb", 0.05), ("M_fire", 0.4), ("M_cave", 0.3)):
        if nm in MATS:
            b = MATS[nm].node_tree.nodes.get("Principled BSDF")
            b.inputs["Emission Strength"].default_value *= k
    day = {}
    for name, ob in GROUPS.items():
        t = time.time()
        day[name] = bake(name + "_day", ob, RES * 2 if name == "village" else RES)
        print("baked day", name, round(time.time() - t, 1), "s scale", day[name], flush=True)
    json.dump({"night": scales, "day": day}, open(os.path.join(OUT, "lightmaps.json"), "w"), indent=1)

for o in SC.objects:
    o.select_set(o.type in ("MESH", "EMPTY"))
for m in bpy.data.materials:
    n = m.node_tree.nodes.get("BAKE") if m.node_tree else None
    if n:
        m.node_tree.nodes.remove(n)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "village.glb"), export_format="GLB", use_selection=True,
                          export_texcoords=True, export_normals=True, export_materials="EXPORT",
                          export_lights=False, export_cameras=False, export_apply=True,
                          export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                          export_draco_position_quantization=16, export_draco_texcoord_quantization=14, export_draco_normal_quantization=12)
print("done in", round(time.time() - t0, 1), "s", OUT, flush=True)
