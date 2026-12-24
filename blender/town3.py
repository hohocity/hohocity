"""HO HO HOLD v3: the compact town, Museum-style. Kit buildings + set pieces, baked day and night lighting.

Run:  blender -b -P town3.py -- [--preview] [--samples N] [--res N] [--export-only]
Writes ../public/game/town/town.glb (static, UV0 = textures, UV1 = lightmap), lm_<group>_{day,night}.png,
lightmaps.json, layout.json (anchors, colliders, heights, paths, lamp/pine/plot lists) and props.glb (moving parts).

Blender space: metres, x east, y north, z up. JSON is written in three.js space (x, y up, z = -north).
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
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "game", "town"))
TMP = os.environ.get("NP_ASSETS") or os.path.join(os.environ.get("TEMP", "/tmp"), "np_assets")
MED = os.path.join(TMP, "x_medieval-village-megakit_12563480", "Medieval Village MegaKit[Standard]", "glTF")
NAT = os.path.join(TMP, "x_stylized-nature-megakit_11055123", "glTF")
FONT = os.path.normpath(os.path.join(HERE, "..", "..", "fonts", "InstrumentSerif-Regular.ttf"))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(n, d): return type(d)(ARGS[ARGS.index(n) + 1]) if n in ARGS else d
OUT = arg("--out", OUT)
PREVIEW = "--preview" in ARGS
EXPORT_ONLY = "--export-only" in ARGS
SAMPLES = arg("--samples", 128)
RES = arg("--res", 2048)
os.makedirs(OUT, exist_ok=True)
random.seed(5)

bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
SC.unit_settings.system = "METRIC"

# ----------------------------------------------------------------------------------------------------------- materials (procedural parts)
MATS = {}
def mat(name, color, rough=0.6, metal=0.0, emit=None, strength=0.0):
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

mat("M_snow", (0.84, 0.87, 0.92), 0.6)
mat("M_path", (0.40, 0.37, 0.34), 0.8)
mat("M_ice", (0.55, 0.68, 0.80), 0.06)
mat("M_wood", (0.30, 0.18, 0.10), 0.6)
mat("M_wood_dark", (0.12, 0.07, 0.04), 0.55)
mat("M_red", (0.45, 0.04, 0.05), 0.5)
mat("M_cream", (0.86, 0.80, 0.68), 0.6)
mat("M_green", (0.05, 0.20, 0.10), 0.6)
mat("M_brass", (0.80, 0.60, 0.30), 0.3, 1.0)
mat("M_iron", (0.05, 0.05, 0.05), 0.45, 0.8)
mat("M_stone", (0.45, 0.42, 0.38), 0.8)
mat("M_brick", (0.35, 0.13, 0.08), 0.8)
mat("M_copper", (0.70, 0.35, 0.18), 0.35, 1.0)
mat("M_ginger", (0.45, 0.24, 0.10), 0.7)
mat("M_icing", (0.95, 0.95, 0.93), 0.5)
mat("M_rock", (0.24, 0.23, 0.22), 0.85)
mat("M_hay", (0.65, 0.52, 0.25), 0.9)
mat("M_canvas_r", (0.55, 0.06, 0.08), 0.7)
mat("M_canvas_w", (0.90, 0.86, 0.78), 0.75)
mat("M_snowbrick", (0.88, 0.91, 0.96), 0.65)
mat("M_gold", (0.95, 0.75, 0.35), 0.25, 1.0)
mat("M_win", (0, 0, 0), 1.0, 0, (1.0, 0.64, 0.32), 8.0)
mat("M_bulb", (0, 0, 0), 1.0, 0, (1.0, 0.78, 0.45), 16.0)
mat("M_bulb_r", (0, 0, 0), 1.0, 0, (1.0, 0.25, 0.2), 14.0)
mat("M_bulb_g", (0, 0, 0), 1.0, 0, (0.3, 1.0, 0.45), 12.0)
mat("M_fire", (0, 0, 0), 1.0, 0, (1.0, 0.42, 0.12), 30.0)
mat("M_cave", (0, 0, 0), 1.0, 0, (0.35, 0.9, 0.45), 3.0)
mat("M_candle", (0.92, 0.88, 0.80), 0.5)

GROUPS = {"core": [], "ground": [], "deco": []}
PROPS = {}
L = {"anchors": {}, "colliders": [], "lamps": [], "plots": [], "pines": [], "stalls": [], "paths": [], "bulbs": [], "train": [], "targets": [], "gates": [], "windows": []}

def to3(p): return [round(p[0], 3), round(p[2], 3), round(-p[1], 3)]
def anchor(name, p, yaw=None):
    L["anchors"][name] = {"p": to3(p)} | ({"yaw": round(yaw, 4)} if yaw is not None else {})
def collider(cx, cy, w, d, h, yaw=0.0, z0=None):
    z = ground_h(cx, cy) if z0 is None else z0
    L["colliders"].append({"c": to3((cx, cy, z + h / 2)), "half": [round(w / 2, 3), round(h / 2, 3), round(d / 2, 3)], "yaw": round(yaw, 4)})

def F(x, y, z=0.0, yaw=0.0):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, "Z")

def finish(name, bm, material, group, M=None, smooth=False):
    if smooth:
        for f in bm.faces: f.smooth = True
    if M is not None: bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in (material if isinstance(material, (list, tuple)) else [material]): me.materials.append(MATS[m])
    ob = bpy.data.objects.new(name, me); SC.collection.objects.link(ob)
    if group in GROUPS: GROUPS[group].append(ob)
    elif group: PROPS.setdefault(group, []).append(ob)
    return ob

def box(m, c, s, M=None, group="core", bevel=0.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=s, verts=bm.verts); bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    if bevel: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES")
    return finish("box", bm, m, group, M)
def cyl(m, c, r, h, M=None, group="core", seg=24, r2=None, cap=True):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=cap, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=(c[0], c[1], c[2] + h / 2), verts=bm.verts)
    return finish("cyl", bm, m, group, M, smooth=seg > 8)
def sphere(m, c, r, M=None, group="core", scale=(1, 1, 1), seg=16):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts); bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    return finish("sph", bm, m, group, M, smooth=True)
def torus(m, c, R, r, M=None, group="core", seg=32, rot=None, rs=8):
    bm = bmesh.new(); rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg; row = []
        for j in range(rs):
            b = 2 * math.pi * j / rs
            row.append(bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b))))
        rings.append(row)
    for i in range(seg):
        for j in range(rs):
            bm.faces.new((rings[i][j], rings[(i + 1) % seg][j], rings[(i + 1) % seg][(j + 1) % rs], rings[i][(j + 1) % rs]))
    if rot is not None: bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    return finish("tor", bm, m, group, M, smooth=True)
def beam(m, a, b, r, M=None, group="core", seg=8):
    a, b = Vector(a), Vector(b); Lh = (b - a).length
    rot = (b - a).normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    T = (M or Matrix()) @ Matrix.Translation(a) @ rot
    return cyl(m, (0, 0, 0), r, Lh, T, group=group, seg=seg)
def slab(m, pts, t, M=None, group="core"):
    bm = bmesh.new(); vs = [Vector(p) for p in pts]
    n = (vs[1] - vs[0]).cross(vs[-1] - vs[0]).normalized()
    top = [bm.verts.new(v) for v in vs]; bot = [bm.verts.new(v - n * t) for v in vs]
    bm.faces.new(top); bm.faces.new(bot[::-1])
    k = len(vs)
    for i in range(k): bm.faces.new((bot[i], bot[(i + 1) % k], top[(i + 1) % k], top[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish("slab", bm, m, group, M)
def text(m, s, M, size, depth=0.03, group="core"):
    cu = bpy.data.curves.new("t", "FONT"); cu.body = s
    try: cu.font = bpy.data.fonts.load(FONT, check_existing=True)
    except Exception: pass
    cu.size = size; cu.align_x = "CENTER"; cu.align_y = "CENTER"; cu.extrude = 0.004; cu.resolution_u = 2
    ob = bpy.data.objects.new("t", cu); SC.collection.objects.link(ob)
    ob.matrix_world = M @ Matrix.Rotation(math.pi / 2, 4, "X")
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    mw = ob.matrix_world.copy(); bpy.data.objects.remove(ob); me.transform(mw)
    me.materials.clear(); me.materials.append(MATS[m])
    o2 = bpy.data.objects.new("text", me); SC.collection.objects.link(o2)
    (GROUPS[group] if group in GROUPS else PROPS.setdefault(group, [])).append(o2)
    return o2
LIGHTS = {"day": [], "night": []}
def plight(p, power, color=(1.0, 0.7, 0.42), radius=0.2, when="night"):
    li = bpy.data.lights.new("pl", "POINT"); li.energy = power; li.color = color; li.shadow_soft_size = radius
    o = bpy.data.objects.new("pl", li); o.location = p; SC.collection.objects.link(o)
    LIGHTS[when].append(o)
    return o

# ----------------------------------------------------------------------------------------------------------- terrain
R_MAP = 72.0
SLED = (-52.0, 0.0)     # top of the sled hill (Blender x, y)
HILLH = (44.0, -40.0)   # holder hill (south-east): Blender y negative = south
def smooth(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t)
def ground_h(x, y):
    h = 0.0
    d = math.hypot(x - SLED[0], y - SLED[1])
    h += 11.0 * (1 - smooth(4, 34, d))                                    # the sled hill rises to the west
    h += 3.2 * (1 - smooth(2, 16, math.hypot(x - HILLH[0], y - HILLH[1])))  # holder hill
    r = math.hypot(x, y)
    h += smooth(R_MAP - 6, R_MAP + 30, r) * 9.0                          # the rim rises into the forest
    h += (math.sin(x * 0.13) * math.cos(y * 0.11) + 0.5 * math.sin(x * 0.31 + y * 0.23)) * 0.35 * smooth(R_MAP - 20, R_MAP, r)
    return h

PATHS = [  # three-free, Blender-space polylines (x, y), width
    ([(0, 0), (0, -44)], 7.0),            # south: market lane to the Sack Shop
    ([(0, 0), (0, 40)], 7.0),             # north: to the toy factory
    ([(0, 0), (40, 0)], 6.0),             # east: the carnival
    ([(0, 0), (-40, 0)], 6.0),            # west: to the sled hill
    ([(0, 0), (28, 30)], 5.0),            # north-east: furnace
    ([(0, 0), (-30, 30)], 5.0),           # north-west: sleigh port, stable
    ([(0, 0), (30, -30)], 5.0),           # south-east: rink, holder hill
    ([(0, 0), (-30, -30)], 5.0),          # south-west: snowball arena
]
SQUARE_R = 15.0
def dist_seg(px, py, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = max(0, min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (a[0] + dx * t), py - (a[1] + dy * t))
def on_path(x, y):
    if math.hypot(x, y) < SQUARE_R: return True
    for pts, w in PATHS:
        for i in range(len(pts) - 1):
            if dist_seg(x, y, pts[i], pts[i + 1]) < w / 2: return True
    return False

def world_uv(ob, k=0.25):
    me = ob.data
    uv = me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")
    for lp in me.loops:
        co = me.vertices[lp.vertex_index].co
        uv.data[lp.index].uv = (co.x * k, co.y * k)

def build_ground():
    N, S = 200, 200.0
    bm = bmesh.new(); vs = []
    for j in range(N + 1):
        row = []
        for i in range(N + 1):
            x, y = -S / 2 + S * i / N, -S / 2 + S * j / N
            row.append(bm.verts.new((x, y, ground_h(x, y))))
        vs.append(row)
    for j in range(N):
        for i in range(N):
            bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
    world_uv(finish("ground", bm, ["M_snow"], "ground", smooth=True), 0.25)
    # heights for physics (three.js heightfield): 101 x 101 over 200 m
    H, n = [], 100
    for i in range(n + 1):            # three x outer (column-major)
        for j in range(n + 1):        # three z inner
            x3, z3 = -S / 2 + S * i / n, -S / 2 + S * j / n
            H.append(round(ground_h(x3, -z3), 3))
    L["heights"] = {"n": n, "size": S, "h": H}
    for pts, w in PATHS: L["paths"].append({"pts": [to3((p[0], p[1], 0))[::2] for p in pts], "w": w})
    build_paths()

def build_paths():
    """Cobbled lanes as smooth ribbons above the snow, with stone kerbs; the square as a cobbled disc."""
    lift = 0.035
    # the square: concentric rings so it follows the ground
    bm = bmesh.new(); seg, rings = 72, 8
    c = bm.verts.new((0, 0, ground_h(0, 0) + lift)); prev = None
    for r in range(1, rings + 1):
        rad = SQUARE_R * r / rings
        ring = [bm.verts.new((rad * math.cos(2 * math.pi * k / seg), rad * math.sin(2 * math.pi * k / seg), 0)) for k in range(seg)]
        for v in ring: v.co.z = ground_h(v.co.x, v.co.y) + lift
        for k in range(seg):
            if prev is None: bm.faces.new((c, ring[k], ring[(k + 1) % seg]))
            else: bm.faces.new((prev[k], ring[k], ring[(k + 1) % seg], prev[(k + 1) % seg]))
        prev = ring
    world_uv(finish("square_cobble", bm, "M_path", "ground", smooth=True), 0.5)
    # a ring of kerb stones round the square (gaps where the lanes leave)
    for k in range(96):
        a0, a1 = 2 * math.pi * k / 96, 2 * math.pi * (k + 1) / 96
        am = (a0 + a1) / 2; x, y = SQUARE_R * math.cos(am), SQUARE_R * math.sin(am)
        if any(dist_seg(x, y, pts[0], pts[1]) < w / 2 + 0.2 for pts, w in PATHS): continue
        box("M_stone", (0, 0, 0.06), (SQUARE_R * (a1 - a0) + 0.02, 0.32, 0.16), F(x, y, ground_h(x, y), am + math.pi / 2), group="ground")
    for pts, w in PATHS:
        a, b = Vector((*pts[0], 0)), Vector((*pts[1], 0))
        d = (b - a); Lh = d.length; d.normalize(); n = Vector((-d.y, d.x, 0))
        t0 = (SQUARE_R - 1.0) / Lh                 # start inside the square
        steps = max(2, int(Lh * (1 - t0) / 1.0))
        bm = bmesh.new(); rows = []
        for i in range(steps + 1):
            t = t0 + (1 - t0) * i / steps; p = a + (b - a) * t
            row = []
            for j in range(5):
                u = -0.5 + j / 4; q = p + n * (u * w)
                row.append(bm.verts.new((q.x, q.y, ground_h(q.x, q.y) + lift + 0.004 * (1 - abs(u) * 2))))
            rows.append(row)
        for i in range(steps):
            for j in range(4): bm.faces.new((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))
        world_uv(finish("lane", bm, "M_path", "ground", smooth=True), 0.5)
        # a round cobbled landing at the far end
        e = b; bm = bmesh.new(); seg = 32
        c = bm.verts.new((e.x, e.y, ground_h(e.x, e.y) + lift - 0.004))
        ring = [bm.verts.new((e.x + w * 0.62 * math.cos(2 * math.pi * k / seg), e.y + w * 0.62 * math.sin(2 * math.pi * k / seg), 0)) for k in range(seg)]
        for v in ring: v.co.z = ground_h(v.co.x, v.co.y) + lift - 0.004
        for k in range(seg): bm.faces.new((c, ring[k], ring[(k + 1) % seg]))
        world_uv(finish("landing", bm, "M_path", "ground", smooth=True), 0.5)
        # kerbs along both edges, broken every few metres
        for s in (-1, 1):
            k = 0.0
            while k < Lh - w * 0.7:
                if k > SQUARE_R + 0.3:
                    p = a + d * (k + 0.9) + n * (s * (w / 2 + 0.12))
                    box("M_stone", (0, 0, 0.05), (1.7, 0.26, 0.14), F(p.x, p.y, ground_h(p.x, p.y), math.atan2(d.y, d.x)), group="ground")
                k += 2.0

# ----------------------------------------------------------------------------------------------------------- the kit (Quaternius Medieval Village, CC0)
TEMPL = {}
def kit(name):
    if name in TEMPL: return TEMPL[name]
    folder = NAT if name.startswith(("Pine", "Rock", "DeadTree", "Bush", "CommonTree")) else MED
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, name + ".gltf"))
    objs = [o for o in bpy.data.objects if o not in before]
    meshes = []
    for o in objs:
        if o.type == "MESH":
            o.hide_render = True; o.hide_viewport = True
            for c in o.users_collection: c.objects.unlink(o)
            meshes.append((o, o.matrix_world.copy()))
        elif o.type != "MESH":
            bpy.data.objects.remove(o)
    TEMPL[name] = meshes
    return meshes
def place(name, M, group="core"):
    out = []
    for o, mw in kit(name):
        c = o.copy(); c.hide_render = False; c.hide_viewport = False
        SC.collection.objects.link(c); c.matrix_world = M @ mw
        GROUPS[group].append(c); out.append(c)
    return out

ROOFS = {"4x4", "4x6", "4x8", "6x6", "6x8", "6x10", "8x8", "8x10"}
def house(x, y, yaw, w, d, floors, style, seed, chimney=True, door=True, sign=None, open_front=False, wreath=True, winmat=None):
    """Kit house, front (local -y in Blender == three +z) facing yaw. w, d in metres (multiples of 2)."""
    R = random.Random(seed)
    z0 = ground_h(x, y) - 0.05
    B = F(x, y, z0, yaw)
    W = "Wall_UnevenBrick" if style == "brick" else "Wall_Plaster"
    corner = "Corner_Exterior_Wood"   # the brick corner piece is 1.4k faces; the timber one reads the same at street distance
    FH = 3.0
    # three.js FACE=+z for the kit == Blender -y. Kit walls face -y (Blender) by default after import.
    sides = [
        (w // 2, lambda i: (-w / 2 + 1 + i * 2, -d / 2, 0.0)),            # front
        (w // 2, lambda i: (w / 2 - 1 - i * 2, d / 2, math.pi)),          # back
        (d // 2, lambda i: (w / 2, -d / 2 + 1 + i * 2, math.pi / 2)),     # right
        (d // 2, lambda i: (-w / 2, d / 2 - 1 - i * 2, -math.pi / 2)),    # left
    ]
    for f in range(floors):
        for si, (cells, pos) in enumerate(sides):
            for i in range(int(cells)):
                px, py, ry = pos(i)
                mid = i == int(cells) // 2
                if si == 0 and f == 0 and mid and door:
                    if open_front:
                        continue
                    piece = f"{W}_Door_Round"
                elif R.random() < 0.62:
                    piece = f"{W}_Window_Wide_Round" if R.random() < 0.6 else f"{W}_Window_Thin_Round"
                else:
                    piece = "Wall_Plaster_WoodGrid" if (style == "plaster" and f > 0 and R.random() < 0.5) else f"{W}_Straight"
                M = B @ F(px, py, f * FH, ry)
                place(piece, M)
                if "Window_Wide" in piece: place("Window_Wide_Round1", M)
                elif "Window_Thin" in piece: place("Window_Thin_Round1", M)
                elif "Door" in piece: place("Door_1_Round", M @ F(-0.53, 0, 0))
                if "Window" in piece and winmat:
                    # a pane the engine lights for this plot's holder (one material per plot)
                    box(winmat, (0, -0.07, 1.68), (1.05 if "Wide" in piece else 0.55, 0.02, 1.4), M)
                if "Window" in piece and si < 2 and not winmat:
                    wp = M @ Vector((0, -0.6 if si == 0 else 0.6, 1.6))
                    plight(wp, 18, radius=0.3)
                    L["windows"].append(to3(M @ Vector((0, 0, 1.6))))
        for cx, cy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            place(corner, B @ F(cx * w / 2, cy * d / 2, f * FH))
    top = floors * FH
    key = f"{w}x{d}"
    if key in ROOFS:
        place(f"Roof_RoundTiles_{key}", B @ F(0, 0, top))
        place(f"Roof_Front_Brick{w}", B @ F(0, -d / 2, top))
        place(f"Roof_Front_Brick{w}", B @ F(0, d / 2, top, math.pi))
    if chimney: place("Prop_Chimney" if R.random() < 0.5 else "Prop_Chimney2", B @ F(w * 0.22, d * 0.18, top))
    if wreath and door and not open_front:
        torus("M_green", (0, -d / 2 - 0.2, 2.6), 0.3, 0.09, B, rot=Matrix.Rotation(math.pi / 2, 4, "X"), seg=20)
        box("M_red", (0, -d / 2 - 0.27, 2.3), (0.2, 0.05, 0.14), B)
    if sign:
        board = B @ Matrix.Translation((0, -d / 2 - 0.25, top + 0.7))
        box("M_wood_dark", (0, 0, 0), (len(sign) * 0.36 + 0.8, 0.1, 0.8), board)
        text("M_gold", sign, board @ Matrix.Translation((0, -0.07, -0.02)), 0.5)
    collider(x, y, w + 0.3, d + 0.3, floors * FH + 2.5, yaw)
    for side in range(4):           # soft snow drifts banked against the walls
        for k in range(2):
            u = R.uniform(-0.35, 0.35)
            px, py = [((u * w), -d / 2 - 0.15), ((u * w), d / 2 + 0.15), (w / 2 + 0.15, u * d), (-w / 2 - 0.15, u * d)][side]
            if side == 0 and abs(px) < 1.6: continue
            sphere("M_snow", (px, py, 0.0), R.uniform(0.9, 1.5), B, scale=(1.0 if side < 2 else 0.45, 0.45 if side < 2 else 1.0, 0.38), seg=12)
    # a string of bulbs along the front eave
    for k in range(int(w * 2) + 1):
        bx = -w / 2 + k * 0.5
        sphere(["M_bulb", "M_bulb_r", "M_bulb_g"][k % 3], (bx, -d / 2 - 0.35, top - 0.25 - 0.08 * math.sin(k / (w * 2) * math.pi)), 0.05, B, seg=6)
    return B

def street_lamp(x, y):
    z = ground_h(x, y); M = F(x, y, z)
    cyl("M_iron", (0, 0, 0), 0.14, 0.35, M, seg=10)
    cyl("M_iron", (0, 0, 0.35), 0.055, 3.1, M, seg=8)
    box("M_iron", (0, 0, 3.5), (0.38, 0.38, 0.07), M)
    box("M_win", (0, 0, 3.75), (0.26, 0.26, 0.4), M)
    cyl("M_iron", (0, 0, 3.97), 0.28, 0.2, M, seg=4, r2=0.02)
    plight((x, y, z + 3.7), 110, radius=0.12)
    L["lamps"].append(to3((x, y, z + 3.75)))
    collider(x, y, 0.4, 0.4, 4.2)

# ----------------------------------------------------------------------------------------------------------- the square
def square():
    # frozen fountain off-centre? no: the giant tree stands at the centre (built in three.js); a stone ring with a brass rail
    cyl("M_stone", (0, 0, ground_h(0, 0)), 4.2, 0.5, seg=48)
    cyl("M_snow", (0, 0, ground_h(0, 0) + 0.5), 4.1, 0.06, seg=48)
    torus("M_brass", (0, 0, ground_h(0, 0) + 0.55), 4.25, 0.05, seg=64)
    anchor("tree", (0, 0, ground_h(0, 0) + 0.55))
    collider(0, 0, 8.4, 8.4, 3.0)
    for k in range(8):
        a = (k + 0.5) / 8 * math.pi * 2
        street_lamp(math.cos(a) * (SQUARE_R - 1.2), math.sin(a) * (SQUARE_R - 1.2))
    # benches facing the tree
    for k in range(6):
        a = k / 6 * math.pi * 2 + 0.26
        x, y = math.cos(a) * 9.5, math.sin(a) * 9.5
        M = F(x, y, ground_h(x, y), a + math.pi / 2)
        box("M_wood", (0, 0, 0.45), (1.8, 0.5, 0.07), M); box("M_wood", (0, 0.24, 0.8), (1.8, 0.05, 0.45), M)
        box("M_snow", (0, 0, 0.5), (1.7, 0.45, 0.04), M)
        for sx in (-0.8, 0.8): box("M_iron", (sx, 0, 0.22), (0.06, 0.5, 0.45), M)
        L.setdefault("benches", []).append({"p": to3(M @ Vector((0, 0, 0.5))), "yaw": round(a + math.pi / 2, 4)})
        collider(x, y, 1.9, 0.7, 1.0, a + math.pi / 2)

# ----------------------------------------------------------------------------------------------------------- landmarks around the square
def front_yaw(x, y):
    """yaw for a building at (x, y) whose front (local -y) faces the square centre: R(yaw) @ (0, -1) == -(x, y) / r."""
    return math.atan2(-x, y)

def toy_factory():
    x, y = 0.0, 40.0
    yaw = front_yaw(x, y)
    B = house(x, y, yaw, 8, 10, 2, "brick", 101, door=True, open_front=True, sign="TOY FACTORY", wreath=False)
    # walk-in: big open front gate with brass frame, a conveyor running from the back to the door
    z = ground_h(x, y)
    box("M_brass", (0, -5.05, 3.0), (2.4, 0.15, 0.15), B)
    for sx in (-1.15, 1.15): box("M_brass", (sx, -5.05, 1.5), (0.15, 0.15, 3.0), B)
    for k in range(6):
        cy = 3.6 - k * 1.5
        box("M_iron", (0, cy, 0.45), (1.3, 1.5, 0.08), B)
        for sx in (-0.6, 0.6): box("M_iron", (sx, cy, 0.22), (0.08, 0.08, 0.45), B)
    box("M_wood_dark", (0, -1.0, 0.52), (1.1, 9.0, 0.04), B)
    for sx in (-0.68, 0.68): box("M_brass", (sx, -1.0, 0.6), (0.05, 9.0, 0.1), B)
    # machines: a press, a wrapping drum, shelves of toys
    box("M_red", (2.4, 2.6, 1.0), (1.4, 1.6, 2.0), B, bevel=0.05)
    cyl("M_copper", (2.4, 0.2, 0.0), 0.7, 2.2, B @ Matrix.Translation((0, 0, 0)), seg=20)
    for sx in (-3.0,):
        for k in range(3):
            box("M_wood", (sx, 1.5 - k * 2.2, 1.2), (1.2, 1.6, 0.06), B); box("M_wood", (sx, 1.5 - k * 2.2, 2.0), (1.2, 1.6, 0.06), B)
            for t in range(3): box(["M_red", "M_green", "M_gold"][t], (sx - 0.3 + t * 0.3, 1.5 - k * 2.2, 1.35), (0.22, 0.22, 0.22), B)
    plight(B @ Vector((0, 0, 4.2)), 600, radius=1.5); plight(B @ Vector((0, 0, 4.2)), 250, radius=1.5, when="day")
    anchor("conveyor_start", B @ Vector((0, 3.4, 0.6)), yaw); anchor("conveyor_end", B @ Vector((0, -5.4, 0.6)), yaw)
    anchor("factory", B @ Vector((0, -6.5, 0)), yaw)

def furnace():
    x, y = 28.0, 30.0
    yaw = front_yaw(x, y)
    B = house(x, y, yaw, 6, 6, 1, "brick", 102, sign="THE FURNACE", wreath=False, door=False)
    cyl("M_brick", (1.4, 1.4, 0), 0.95, 15.0, B, seg=20, r2=0.75)
    for zz in (4.0, 8.0, 12.0, 14.6): cyl("M_iron", (1.4, 1.4, zz), 1.0 - zz * 0.016, 0.25, B, seg=20)
    anchor("furnace_smoke", B @ Vector((1.4, 1.4, 15.3)), yaw)
    box("M_stone", (0, -3.25, 1.4), (3.2, 0.5, 2.8), B)
    # The recessed fire, its vaulted lining and grate are animated in Furnace.tsx.
    plight(B @ Vector((0, -4.6, 1.2)), 700, color=(1.0, 0.45, 0.15), radius=0.8)
    plight(B @ Vector((0, -4.6, 1.2)), 120, color=(1.0, 0.45, 0.15), radius=0.8, when="day")
    anchor("furnace_mouth", B @ Vector((0, -3.6, 0.9)), yaw)
    for sx in (-0.45, 0.45): box("M_iron", (sx, -8.5, 0.08), (0.08, 10.0, 0.08), B)
    for i in range(16): box("M_wood", (0, -3.9 - i * 0.62, 0.04), (1.3, 0.2, 0.06), B)
    anchor("cart_start", B @ Vector((0, -13.0, 0.12)), yaw); anchor("cart_end", B @ Vector((0, -4.0, 0.12)), yaw)
    for i in range(16):
        sphere("M_iron", (2.4 + random.uniform(-0.6, 0.6), -4.2 + random.uniform(-0.6, 0.6), random.uniform(0.1, 0.35)), random.uniform(0.18, 0.35), B, seg=8)

def bell_tower():
    x, y = -15.0, 20.0
    yaw = front_yaw(x, y)
    B = house(x, y, yaw, 4, 4, 3, "plaster", 103, chimney=False, sign=None)
    z = 9.0
    for sx in (-1, 1):
        for sy in (-1, 1): box("M_stone", (sx * 1.6, sy * 1.6, z + 1.6), (0.5, 0.5, 3.2), B)
    box("M_stone", (0, 0, z + 3.3), (4.4, 4.4, 0.4), B)
    cyl("M_red", (0, 0, z + 3.5), 3.0, 4.0, B, seg=4, r2=0.05)
    sphere("M_gold", (0, 0, z + 7.6), 0.25, B, seg=10)
    anchor("bell", B @ Vector((0, 0, z + 2.6)), yaw)

def post_office():
    x, y = 17.0, 19.0
    B = house(x, y, front_yaw(x, y), 6, 6, 2, "plaster", 104, sign="POST OFFICE")
    box("M_red", (2.2, -3.8, 0.75), (0.6, 0.6, 1.5), B, bevel=0.06)
    anchor("mailbox", B @ Vector((2.2, -3.8, 1.6)))

def workshop_and_scale():
    x, y = -19.0, -14.0
    yaw = front_yaw(x, y)
    B = house(x, y, yaw, 6, 6, 1, "plaster", 105, sign="ELF WORKSHOP")
    sx, sy = -12.5, -9.5
    M = F(sx, sy, ground_h(sx, sy), front_yaw(sx, sy))
    cyl("M_stone", (0, 0, 0), 1.2, 0.45, M, seg=24); cyl("M_brass", (0, 0, 0.45), 0.9, 0.12, M, seg=24)
    cyl("M_brass", (0, 0, 0.55), 0.13, 3.3, M, seg=14); sphere("M_brass", (0, 0, 3.95), 0.2, M, seg=12)
    anchor("scale_pivot", M @ Vector((0, 0, 3.8)), front_yaw(sx, sy))
    collider(sx, sy, 2.4, 2.4, 4.2)

def townhouses():
    spots = [(20, 8), (-20, 6), (19, -8), (-8, 22), (8, 22), (-22, -4), (14, -20), (-12, 26), (24, 18), (-26, 12), (34, 14), (-34, -14)]
    for i, (x, y) in enumerate(spots):
        two = i % 3 != 1
        house(x, y, front_yaw(x, y), random.choice((4, 6)), random.choice((6, 8)) if two else 6, 2 if two else 1,
              ("plaster", "brick")[i % 2], 200 + i)

# ----------------------------------------------------------------------------------------------------------- set pieces
def carnival():
    # Ferris wheel: A-frame base (baked); the rotor and gondolas are props
    x, y = 44.0, 8.0
    z = ground_h(x, y)
    M = F(x, y, z, math.pi / 2)
    H = 10.5
    for sx in (-1.2, 1.2):
        beam("M_iron", (sx, -4.0, 0), (sx, 0, H), 0.12, M); beam("M_iron", (sx, 4.0, 0), (sx, 0, H), 0.12, M)
        beam("M_iron", (sx, -2.6, 3.4), (sx, 2.6, 3.4), 0.06, M)
    beam("M_brass", (-1.3, 0, H), (1.3, 0, H), 0.16, M)
    box("M_wood", (0, 0, 0.15), (4.0, 9.5, 0.3), M)
    anchor("ferris", M @ Vector((0, 0, H)), math.pi / 2)
    collider(x, y, 4, 10, 12, math.pi / 2)
    # carousel base (baked); its canopy and riders turn (props)
    cx, cy = 34.0, -10.0
    zc = ground_h(cx, cy)
    cyl("M_stone", (cx, cy, zc), 4.0, 0.3, seg=48); torus("M_brass", (cx, cy, zc + 0.3), 4.02, 0.06, seg=64)
    anchor("carousel", (cx, cy, zc + 0.35))
    collider(cx, cy, 8.4, 8.4, 4.0)
    for k in range(16):
        a = k / 16 * math.pi * 2
        sphere(["M_bulb", "M_bulb_r"][k % 2], (cx + math.cos(a) * 4.1, cy + math.sin(a) * 4.1, zc + 0.35), 0.06, seg=6)
    plight((cx, cy, zc + 4.0), 300, radius=1.0)
    # a ticket booth
    house(38.0, 20.0, front_yaw(38, 20), 4, 4, 1, "plaster", 301, chimney=False, sign=None)

def ice_rink():
    x, y = 30.0, -30.0
    z = ground_h(x, y)
    rx, ry = 11.0, 7.0
    bm = bmesh.new(); seg = 64
    c = bm.verts.new((0, 0, 0.06)); ring = [bm.verts.new((rx * math.cos(2 * math.pi * k / seg), ry * math.sin(2 * math.pi * k / seg), 0.06)) for k in range(seg)]
    for k in range(seg): bm.faces.new((c, ring[k], ring[(k + 1) % seg]))
    finish("ice", bm, "M_ice", "core", F(x, y, z))
    for k in range(seg):
        a0, a1 = 2 * math.pi * k / seg, 2 * math.pi * (k + 1) / seg
        p0 = Vector(((rx + 0.15) * math.cos(a0), (ry + 0.15) * math.sin(a0), 0)); p1 = Vector(((rx + 0.15) * math.cos(a1), (ry + 0.15) * math.sin(a1), 0))
        mid = (p0 + p1) / 2; ang = math.atan2(p1.y - p0.y, p1.x - p0.x)
        if 13 < k < 19: continue  # the gate, facing the square
        box("M_wood", (0, 0, 0.35), ((p1 - p0).length + 0.02, 0.12, 0.7), F(x + mid.x, y + mid.y, z, ang))
        box("M_snow", (0, 0, 0.73), ((p1 - p0).length + 0.02, 0.16, 0.06), F(x + mid.x, y + mid.y, z, ang))
    for k in range(6):
        a = k / 6 * math.pi * 2
        street_lamp(x + (rx + 1.2) * math.cos(a), y + (ry + 1.2) * math.sin(a))
    L["rink"] = {"c": to3((x, y, z + 0.08)), "rx": rx - 1.0, "ry": ry - 0.8}
    house(x + 14, y + 4, front_yaw(x + 14, y + 4) + 0.6, 4, 4, 1, "plaster", 302, sign=None)   # skate rental hut

def stall(kind, x, y, yaw, i):
    z = ground_h(x, y); B = F(x, y, z, yaw)
    w, d, h = 2.8, 1.8, 2.4
    roofm = {"ginger": "M_ginger", "cocoa": "M_red", "ornament": "M_green", "candle": "M_wood_dark", "toys": "M_red", "chestnut": "M_wood"}[kind]
    for sx in (-w / 2, w / 2):
        for sy in (-d / 2, d / 2): box("M_wood", (sx, sy, h / 2), (0.14, 0.14, h), B)
    box("M_wood", (0, d / 2, h / 2), (w, 0.08, h), B)
    box("M_wood_dark", (0, -d / 2 + 0.2, 0.55), (w, 0.5, 1.1), B)
    box("M_wood", (0, -d / 2 + 0.15, 1.13), (w + 0.15, 0.7, 0.07), B)
    # pitched roof, each stall its own colour, snow on top
    for s in (-1, 1):
        slab(roofm, [(-w / 2 - 0.35, s * 0.05, h + 0.95), (w / 2 + 0.35, s * 0.05, h + 0.95), (w / 2 + 0.35, s * (d / 2 + 0.5), h), (-w / 2 - 0.35, s * (d / 2 + 0.5), h)][:: (1 if s > 0 else -1)], 0.1, B)
        slab("M_snow", [(-w / 2 - 0.3, s * 0.05, h + 1.06), (w / 2 + 0.3, s * 0.05, h + 1.06), (w / 2 + 0.3, s * (d / 2 + 0.38), h + 0.2), (-w / 2 - 0.3, s * (d / 2 + 0.38), h + 0.2)][:: (1 if s > 0 else -1)], 0.08, B)
    # valance with scallops in red/cream
    for k in range(8):
        xx = -w / 2 - 0.3 + (k + 0.5) * (w + 0.6) / 8
        sphere(["M_canvas_r", "M_canvas_w"][k % 2], (xx, -d / 2 - 0.5, h - 0.05), 0.2, B, scale=(1.0, 0.2, 0.75), seg=10)
    for k in range(12):
        xx = -w / 2 + k * w / 11
        sphere(["M_bulb", "M_bulb_r", "M_bulb_g"][k % 3], (xx, -d / 2 - 0.52, h - 0.35 - 0.12 * math.sin(k / 11 * math.pi)), 0.05, B, seg=6)
    # the wares
    if kind == "ginger":
        for k in range(4):
            bx = -0.9 + k * 0.6
            box("M_ginger", (bx, -d / 2 + 0.2, 1.32), (0.36, 0.32, 0.3), B)
            slab("M_icing", [(bx - 0.22, -d / 2 + 0.0, 1.47), (bx + 0.22, -d / 2 + 0.0, 1.47), (bx + 0.22, -d / 2 + 0.2, 1.65), (bx - 0.22, -d / 2 + 0.2, 1.65)], 0.04, B)
    elif kind == "cocoa":
        cyl("M_copper", (-0.6, -d / 2 + 0.2, 1.17), 0.4, 0.55, B, seg=20)
        anchor("cocoa_steam", B @ Vector((-0.6, -d / 2 + 0.2, 1.8)))
        for k in range(5): cyl(["M_red", "M_cream"][k % 2], (0.2 + k * 0.22, -d / 2 + 0.1, 1.17), 0.07, 0.14, B, seg=10)
    elif kind == "ornament":
        for k in range(14):
            xx = -w / 2 + 0.2 + k * (w - 0.4) / 13
            beam("M_iron", (xx, -d / 2 - 0.2, h - 0.05), (xx, -d / 2 - 0.2, h - 0.5 - 0.2 * (k % 3)), 0.006, B, seg=4)
            sphere(["M_red", "M_gold", "M_green", "M_canvas_w"][k % 4], (xx, -d / 2 - 0.2, h - 0.58 - 0.2 * (k % 3)), 0.09, B, seg=10)
    elif kind == "candle":
        for k in range(9):
            hh = 0.15 + 0.1 * (k % 3)
            cyl("M_candle", (-1.0 + k * 0.25, -d / 2 + 0.2, 1.17), 0.05, hh, B, seg=10)
            sphere("M_bulb", (-1.0 + k * 0.25, -d / 2 + 0.2, 1.17 + hh + 0.05), 0.025, B, scale=(1, 1, 1.8), seg=6)
    elif kind == "toys":
        box("M_red", (-0.7, -d / 2 + 0.2, 1.4), (0.5, 0.2, 0.5), B)                     # a rocking horse silhouette block
        cyl("M_red", (0.3, -d / 2 + 0.2, 1.17), 0.18, 0.3, B, seg=14); cyl("M_gold", (0.3, -d / 2 + 0.2, 1.47), 0.19, 0.03, B, seg=14)  # a drum
        cyl("M_green", (0.85, -d / 2 + 0.2, 1.17), 0.15, 0.25, B, seg=14)
    elif kind == "chestnut":
        cyl("M_iron", (0, -d / 2 + 0.2, 1.17), 0.35, 0.18, B, seg=16)
        box("M_fire", (0, -d / 2 + 0.2, 1.36), (0.4, 0.4, 0.02), B)
    sign = {"ginger": "GINGERBREAD", "cocoa": "HOT COCOA", "ornament": "ORNAMENTS", "candle": "CANDLES", "toys": "TOYS", "chestnut": "CHESTNUTS"}[kind]
    board = B @ Matrix.Translation((0, -d / 2 - 0.55, h + 0.55))
    box("M_wood_dark", (0, 0, 0), (2.2, 0.07, 0.5), board)
    text("M_gold", sign, board @ Matrix.Translation((0, -0.05, 0)), 0.3)
    plight(B @ Vector((0, -d / 2 - 0.7, h - 0.4)), 60, radius=0.4)
    L["stalls"].append({"kind": kind, "p": to3(B @ Vector((0, -d / 2 - 1.0, 0))), "yaw": round(yaw, 4)})
    collider(x, y, w + 0.4, d + 0.6, h + 1.2, yaw)

def market():
    kinds = ["ginger", "cocoa", "ornament", "candle", "toys", "chestnut"]
    for i, kd in enumerate(kinds):
        side = -1 if i % 2 == 0 else 1
        y = -20.0 - (i // 2) * 6.0
        x = side * 5.6
        stall(kd, x, y, math.pi / 2 * (-side) + 0.0, i)
    # string lights zig-zagging across the lane
    for k in range(5):
        y0 = -18.0 - k * 4.5
        for t in range(14):
            u = t / 13
            xx = -5 + u * 10
            zz = 4.2 - math.sin(u * math.pi) * 0.7
            sphere(["M_bulb", "M_bulb_r", "M_bulb_g"][t % 3], (xx, y0 - u * 1.2, ground_h(xx, y0) + zz), 0.06, seg=6)
    # Santa's Sack Shop: an octagonal pavilion with a gold dome closing the lane
    x, y = 0.0, -46.0
    z = ground_h(x, y)
    B = F(x, y, z, 0.0)
    cyl("M_stone", (0, 0, 0), 5.2, 0.5, B, seg=8)
    for k in range(8):
        a = k / 8 * math.pi * 2 + math.pi / 8
        cyl("M_cream", (4.4 * math.cos(a), 4.4 * math.sin(a), 0.5), 0.28, 4.2, B, seg=12)
        cyl("M_gold", (4.4 * math.cos(a), 4.4 * math.sin(a), 4.55), 0.36, 0.2, B, seg=12)
    cyl("M_red", (0, 0, 4.7), 5.2, 0.6, B, seg=8)
    torus("M_gold", (0, 0, 5.3), 5.0, 0.12, B, seg=8)
    sphere("M_gold", (0, 0, 5.3), 4.6, B, scale=(1, 1, 0.55), seg=24)
    cyl("M_gold", (0, 0, 7.8), 0.12, 1.4, B, seg=8); sphere("M_gold", (0, 0, 9.3), 0.35, B, seg=10)
    cyl("M_wood_dark", (0, 0, 0.5), 1.8, 1.05, B, seg=8)   # the counter, round
    for k in range(24):
        a = k / 24 * math.pi * 2
        sphere(["M_bulb", "M_bulb_r"][k % 2], (5.25 * math.cos(a), 5.25 * math.sin(a), 4.68), 0.07, B, seg=6)
    plight(B @ Vector((0, 0, 3.8)), 500, radius=1.2); plight(B @ Vector((0, 0, 3.8)), 120, radius=1.2, when="day")
    anchor("shop", B @ Vector((0, 2.2, 0.5)))        # the counter side facing the lane (north, +y)
    anchor("shop_sign", B @ Vector((0, 5.35, 4.95)))
    anchor("sack", B @ Vector((0, 0, 1.55)))
    collider(x, y, 3.8, 3.8, 1.6)

def snowball_arena():
    x, y = -32.0, -30.0
    z = ground_h(x, y)
    w, d = 16.0, 12.0
    for sx in (-1, 1):
        for k in range(int(d / 1.0)):
            box("M_snowbrick", (x + sx * w / 2, y - d / 2 + 0.5 + k, z + 0.5), (0.7, 0.95, 1.0), bevel=0.08)
    for k in range(int(w / 1.0)):
        if 6 <= k <= 9: continue
        box("M_snowbrick", (x - w / 2 + 0.5 + k, y + d / 2, z + 0.5), (0.95, 0.7, 1.0), bevel=0.08)
        box("M_snowbrick", (x - w / 2 + 0.5 + k, y - d / 2, z + 0.5), (0.95, 0.7, 1.0), bevel=0.08)
    for fx, fy in ((-4, 1), (3, -2), (0, 3)):
        for k in range(3): box("M_snowbrick", (x + fx + k * 0.9 - 0.9, y + fy, z + 0.4), (0.85, 0.6, 0.8), bevel=0.08)
        collider(x + fx, y + fy, 2.8, 0.7, 0.9)
    for k in range(5):
        tx, ty = x - 6 + k * 3.0, y - d / 2 + 1.2
        beam("M_wood", (tx, ty, z), (tx, ty, z + 1.4), 0.05)
        L["targets"].append({"p": to3((tx, ty, z + 1.7)), "yaw": 0.0})
    for sx in (-1, 1): collider(x + sx * w / 2, y, 0.8, d, 1.1)
    collider(x - w / 4 - 1, y + d / 2, w / 2 - 2, 0.8, 1.1); collider(x + w / 4 + 1, y + d / 2, w / 2 - 2, 0.8, 1.1)
    collider(x, y - d / 2, w, 0.8, 1.1)
    anchor("arena", (x, y, z))

def sled_hill():
    # a start platform at the top, gates down the run toward the square, sleds waiting at the bottom
    tx, ty = SLED[0] + 2.0, SLED[1]
    z = ground_h(tx, ty)
    M = F(tx, ty, z, -math.pi / 2)
    box("M_wood", (0, 0, 0.3), (4.0, 3.0, 0.3), M)
    for sx in (-1.8, 1.8):
        beam("M_wood", (sx, -1.3, 0), (sx, -1.3, 2.6), 0.08, M)
    box("M_red", (0, -1.3, 2.5), (3.8, 0.1, 0.5), M)
    text("M_gold", "SLED HILL", M @ Matrix.Translation((0, -1.37, 2.5)), 0.32)
    anchor("sled_start", (tx + 2.5, ty, z + 0.5), -math.pi / 2)
    for k in range(6):
        gx = SLED[0] + 9 + k * 5.0
        gy = (2.5 if k % 2 else -2.5)
        gz = ground_h(gx, gy)
        for s in (-1, 1):
            beam(["M_red", "M_brass"][k % 2], (gx, gy + s * 1.5, gz), (gx, gy + s * 1.5, gz + 1.6), 0.05)
        L["gates"].append({"p": to3((gx, gy, gz)), "w": 3.0})
    anchor("sled_end", (-16.0, 0.0, ground_h(-16, 0)))

def stable_and_port():
    x, y = -30.0, 30.0
    yaw = front_yaw(x, y)
    B = house(x, y, yaw, 8, 6, 1, "plaster", 401, sign="REINDEER STABLE", door=True, open_front=True)
    for k in range(3):
        bx = -2.6 + k * 2.6
        box("M_wood", (bx + 1.3, -0.5, 0.6), (0.12, 4.0, 1.2), B)
        box("M_hay", (bx, 1.6, 0.35), (1.6, 1.0, 0.7), B)
    anchor("stable", B @ Vector((0, -4.5, 0)), yaw)
    # the sleigh port: a raised deck and a ramp out toward the forest
    px, py = -44.0, 40.0
    pyaw = front_yaw(px, py)
    P = F(px, py, ground_h(px, py), pyaw)
    box("M_wood", (0, 0, 1.4), (8.0, 10.0, 0.3), P)
    box("M_snow", (0, 0, 1.6), (7.8, 9.8, 0.08), P)
    for sx in (-3.6, 3.6):
        for sy in (-4.4, 0, 4.4): box("M_wood_dark", (sx, sy, 0.7), (0.3, 0.3, 1.4), P)
    slab("M_wood", [(-1.6, 5.0, 1.55), (1.6, 5.0, 1.55), (1.6, 11.0, 3.0), (-1.6, 11.0, 3.0)], 0.2, P)
    for k in range(6): box("M_wood", (0, -5.3 - k * 0.42, 1.3 - k * 0.24), (2.2, 0.42, 0.12), P)
    anchor("sleigh_pad", P @ Vector((0, 0, 1.68)), pyaw); anchor("sleigh_launch", P @ Vector((0, 11.0, 3.1)), pyaw)
    collider(px, py, 8.2, 10.2, 1.7, pyaw)
    street_lamp(*(P @ Vector((4.4, -4.8, 0)))[:2]); street_lamp(*(P @ Vector((-4.4, -4.8, 0)))[:2])

def krampus_cave():
    x, y = -60.0, -20.0
    z = ground_h(x, y)
    yaw = front_yaw(x, y)
    M = F(x, y, z, yaw)
    random.seed(4)
    for i in range(22):
        a = random.uniform(0, 2 * math.pi); r = random.uniform(0.5, 4.5)
        px, py = r * math.cos(a), r * math.sin(a) + 1.5
        if py < -0.8 and abs(px) < 1.8: continue
        s = random.uniform(1.6, 3.2)
        sphere("M_rock", (px, py, random.uniform(0.3, 2.2)), s, M, scale=(1.0, 0.9, 0.78), seg=10)
    for i in range(7):
        a = random.uniform(0, 2 * math.pi)
        sphere("M_snow", (2.3 * math.cos(a), 2.3 * math.sin(a) + 1.6, 3.4 + random.uniform(-0.3, 0.4)), random.uniform(1.0, 1.7), M, scale=(1.2, 1.1, 0.35), seg=10)
    box("M_cave", (0, -0.1, 1.4), (2.0, 0.1, 2.6), M)
    plight(M @ Vector((0, -1.2, 1.4)), 90, color=(0.35, 0.95, 0.5), radius=0.6)
    anchor("cave_mouth", M @ Vector((0, -2.0, 0)), yaw)
    collider(x, y + 0, 9, 9, 5, yaw)

def holder_hill():
    cx, cy = HILLH
    for k in range(12):
        row, col = divmod(k, 4)
        x = cx - 9 + col * 6.0 + (row % 2) * 1.5
        y = cy + 6 - row * 6.0
        yaw = front_yaw(x, y)
        mat(f"M_plotwin_{k:02d}", (0.05 + k * 0.001, 0.06, 0.09), 0.2, 0, (1.0, 0.64, 0.32), 0.0)
        house(x, y, yaw, 4, 4, 1 + (k % 3 == 0), ("plaster", "brick")[k % 2], 500 + k, chimney=True, winmat=f"M_plotwin_{k:02d}")
        L["plots"].append({"p": to3((x, y, ground_h(x, y))), "yaw": round(yaw, 4)})
    anchor("hill", (cx, cy, ground_h(cx, cy) + 2))

def train_track():
    rx, ry = 64.0, 60.0
    pts = []
    seg = 160
    for k in range(seg):
        a = 2 * math.pi * k / seg
        x, y = rx * math.cos(a), ry * math.sin(a)
        z = min(ground_h(x, y), 2.0)
        pts.append((x, y, z))
    for k in range(seg):
        a, b = Vector(pts[k]), Vector(pts[(k + 1) % seg])
        mid = (a + b) / 2; ang = math.atan2(b.y - a.y, b.x - a.x)
        M = F(mid.x, mid.y, mid.z, ang)
        box("M_wood_dark", (0, 0, 0.18), ((b - a).length * 0.4, 1.8, 0.12), M)
        for s in (-0.55, 0.55): box("M_iron", (0, s, 0.3), ((b - a).length + 0.02, 0.08, 0.1), M)
        # embankment so the rails sit on a bed above the snow
        box("M_path", (0, 0, 0.05), ((b - a).length + 0.02, 2.6, 0.2), M)
    L["train"] = [to3(p) for p in pts[::2]]

def decor():
    # snowmen, little decorated trees, gift piles round the square
    for (x, y, s) in ((10, -12, 1.0), (-10, 12, 0.9), (22, -22, 1.1), (-24, 22, 0.95)):
        z = ground_h(x, y); M = F(x, y, z, front_yaw(x, y))
        for zz, r in ((0.45, 0.5), (1.15, 0.36), (1.65, 0.25)): sphere("M_snow", (0, 0, zz * s), r * s, M, seg=16)
        cyl("M_iron", (0, 0, 1.86 * s), 0.2 * s, 0.05 * s, M, seg=14); cyl("M_iron", (0, 0, 1.9 * s), 0.14 * s, 0.3 * s, M, seg=14)
        cyl("M_red", (0, 0, 1.94 * s), 0.145 * s, 0.05 * s, M, seg=14)
        torus("M_red", (0, 0, 1.42 * s), 0.27 * s, 0.06 * s, M, seg=18)
        collider(x, y, 1.0, 1.0, 1.9)
    # pines: a ring of forest outside the town (instanced in three.js, positions here)
    random.seed(21)
    for i in range(900):
        a = random.uniform(0, 2 * math.pi); r = random.uniform(70, 98)
        x, y = r * math.cos(a), r * math.sin(a)
        if any((p["p"][0] - x) ** 2 + (p["p"][2] + y) ** 2 < 10 for p in L["pines"][-40:]): continue
        L["pines"].append({"p": to3((x, y, ground_h(x, y) - 0.1)), "s": round(random.uniform(1.1, 2.0), 2), "k": random.randint(1, 5)})
    for i in range(60):
        a = random.uniform(0, 2 * math.pi); r = random.uniform(48, 66)
        x, y = r * math.cos(a), r * math.sin(a)
        if on_path(x, y) or any(math.hypot(x - c["c"][0], -y - c["c"][2]) < max(c["half"][0], c["half"][2]) + 3 for c in L["colliders"]): continue
        L["pines"].append({"p": to3((x, y, ground_h(x, y) - 0.1)), "s": round(random.uniform(0.9, 1.5), 2), "k": random.randint(1, 5)})


def snow_pine(x, y, s, M=None, group="core", seed=0):
    """A stylised fir: jagged tiers of evergreen, each capped with snow. ~400 tris."""
    R = random.Random(seed)
    T = (M or Matrix()) @ Matrix.Translation((x, y, 0 if M is not None else ground_h(x, y) - 0.05)) @ Matrix.Rotation(R.uniform(0, 6.28), 4, "Z") @ Matrix.Scale(s, 4)
    cyl("M_wood_dark", (0, 0, 0), 0.22, 1.2, T, group=group, seg=6)
    tiers = 5; H = 6.4; base = 0.8
    for i in range(tiers):
        u = i / tiers
        z0 = base + u * (H - base) * 0.92; r = 2.3 * (1 - u * 0.78); h = 2.3 - u * 0.9
        for part in ("M_green", "M_snow"):
            bm = bmesh.new(); seg = 14
            if part == "M_green":
                ring = [bm.verts.new(((r if k % 2 == 0 else r * 0.74) * math.cos(2 * math.pi * k / seg), (r if k % 2 == 0 else r * 0.74) * math.sin(2 * math.pi * k / seg), z0 - (0.18 if k % 2 == 0 else 0.0))) for k in range(seg)]
                top = bm.verts.new((0, 0, z0 + h))
            else:
                rr = r * 0.62
                ring = [bm.verts.new(((rr if k % 2 == 0 else rr * 0.8) * math.cos(2 * math.pi * k / seg + 0.1), (rr if k % 2 == 0 else rr * 0.8) * math.sin(2 * math.pi * k / seg + 0.1), z0 + h * 0.42)) for k in range(seg)]
                top = bm.verts.new((0, 0, z0 + h + 0.05))
            for k in range(seg): bm.faces.new((ring[k], ring[(k + 1) % seg], top))
            bot = bm.verts.new((0, 0, z0 + (0.1 if part == "M_green" else h * 0.42 - 0.05)))
            for k in range(seg): bm.faces.new((ring[(k + 1) % seg], ring[k], bot))
            finish("pine", bm, part, group, T, smooth=False)

def free_spot(x, y, pad):
    if on_path(x, y) or math.hypot(x, y) < SQUARE_R + 2: return False
    for c in L["colliders"]:
        if math.hypot(x - c["c"][0], -y - c["c"][2]) < max(c["half"][0], c["half"][2]) + pad: return False
    rk = L.get("rink")
    if rk and ((x - rk["c"][0]) / (rk["rx"] + 3)) ** 2 + ((-y - rk["c"][2]) / (rk["ry"] + 3)) ** 2 < 1: return False
    if math.hypot(x + 32, y + 30) < 11 or math.hypot(x - HILLH[0], y - HILLH[1]) < 14: return False
    if abs(y) < 5 and SLED[0] < x < -14: return False
    return True

def dress():
    """Fill the gaps between set pieces so the town reads dense: pines, wagons, crates, fences, lights."""
    R = random.Random(77)
    # pines planted in the town (baked), clustered in twos and threes
    n = 0
    for i in range(900):
        if n >= 70: break
        a = R.uniform(0, 2 * math.pi); r = R.uniform(20, 64)
        x, y = r * math.cos(a), r * math.sin(a)
        if not free_spot(x, y, 2.5): continue
        for j in range(R.randint(1, 3)):
            px, py = x + R.uniform(-2.5, 2.5), y + R.uniform(-2.5, 2.5)
            if not free_spot(px, py, 2.0): continue
            s = R.uniform(0.75, 1.35)
            snow_pine(px, py, s, seed=R.randint(0, 99999))
            sphere("M_snow", (px, py, ground_h(px, py) - 0.05), 1.3 * s, scale=(1, 1, 0.22), seg=10)
            collider(px, py, 0.9, 0.9, 6.0); n += 1
    # rocks and bushes poking through the snow
    for i in range(40):
        a = R.uniform(0, 2 * math.pi); r = R.uniform(22, 66)
        x, y = r * math.cos(a), r * math.sin(a)
        if not free_spot(x, y, 1.5): continue
        place(R.choice(("Rock_Medium_1", "Rock_Medium_2", "Rock_Medium_3")), F(x, y, ground_h(x, y) - 0.15, R.uniform(0, 6.28)) @ Matrix.Scale(R.uniform(0.7, 1.3), 4))
    # wagons loaded with crates by the factory, the post office and the market
    for (x, y) in ((7.5, 36.0), (17.5, 26.0), (-8.0, -38.0), (-24.0, 34.0)):
        yaw = R.uniform(0, 6.28)
        place("Prop_Wagon", F(x, y, ground_h(x, y), yaw))
        collider(x, y, 3.2, 3.2, 2.2, yaw)
    for (x, y, k) in ((-5.5, 34.0, 3), (5.5, 30.0, 2), (12.0, 18.0, 2), (-9.0, -16.0, 2), (9.0, -42.0, 3), (-25.0, 24.0, 2), (31.0, 24.5, 2)):
        if not free_spot(x, y, 0.6) and not on_path(x, y): continue
        z = ground_h(x, y); yaw = R.uniform(0, 6.28)
        for j in range(k):
            ox, oy, oz = (j % 2) * 1.05, 0.0, (j // 2) * 1.0
            place("Prop_Crate", F(x, y, z, yaw) @ F(ox, oy, oz, R.uniform(-0.2, 0.2)))
        box("M_snow", (0.5, 0, (k // 2) * 1.0 + 1.0), (1.9 if k > 1 else 0.9, 0.85, 0.08), F(x, y, z, yaw))
        collider(x, y, 2.4, 2.4, 1.2 + (k // 2), yaw)
    # a wooden fence round the holder hill and the stable paddock
    def fence(cx, cy, rx, ry, gap_a=None):
        seg = max(12, int((rx + ry) * 1.1))
        for k in range(seg):
            a0, a1 = 2 * math.pi * k / seg, 2 * math.pi * (k + 1) / seg
            if gap_a is not None and abs(math.atan2(math.sin((a0 + a1) / 2 - gap_a), math.cos((a0 + a1) / 2 - gap_a))) < 0.22: continue
            p0 = Vector((cx + rx * math.cos(a0), cy + ry * math.sin(a0), 0)); p1 = Vector((cx + rx * math.cos(a1), cy + ry * math.sin(a1), 0))
            m = (p0 + p1) / 2; ang = math.atan2(p1.y - p0.y, p1.x - p0.x); ln = (p1 - p0).length
            M = F(m.x, m.y, ground_h(m.x, m.y), ang)
            box("M_wood", (-ln / 2, 0, 0.55), (0.12, 0.12, 1.1), M)
            for zz in (0.45, 0.85): box("M_wood", (0, 0, zz), (ln + 0.05, 0.06, 0.12), M)
            box("M_snow", (0, 0, 0.93), (ln + 0.05, 0.1, 0.04), M)
    fence(HILLH[0], HILLH[1], 15.0, 12.5, gap_a=math.atan2(-HILLH[1], -HILLH[0]))
    fence(-38.0, 23.0, 6.0, 4.5, gap_a=0.4)
    anchor("paddock", (-38.0, 23.0, ground_h(-38, 23)))
    # garlands of bulbs strung between the square's lamps, and a wreath with a bow on every lamp
    ring = [Vector(p) for p in L["lamps"][:8]]
    for i in range(len(ring)):
        a3, b3 = ring[i], ring[(i + 1) % len(ring)]
        a = Vector((a3.x, -a3.z, a3.y - 0.15)); b = Vector((b3.x, -b3.z, b3.y - 0.15))
        previous = a
        for t in range(1, 17):
            u = t / 16; p = a.lerp(b, u); p.z -= math.sin(u * math.pi) * 0.9
            beam("M_iron", tuple(previous), tuple(p), 0.017)
            previous = p
            if t < 16: sphere(["M_bulb", "M_bulb_r", "M_bulb_g"][t % 3], tuple(p), 0.047, seg=8)
    for lp in L["lamps"]:
        x, y, z = lp[0], -lp[2], lp[1]
        torus("M_green", (x, y, z - 1.15), 0.2, 0.06, seg=14, rot=Matrix.Rotation(math.pi / 2, 4, "X"))
        box("M_red", (x, y - 0.07, z - 1.3), (0.16, 0.04, 0.1))
    # gift heaps and a sleigh-shaped bench at the foot of each landmark
    for nm in ("factory", "stable", "mailbox"):
        an = L["anchors"].get(nm)
        if not an: continue
        x, y = an["p"][0] + 2.2, -an["p"][2] + 0.6
        for k in range(4):
            s = R.uniform(0.3, 0.55)
            box(R.choice(("M_red", "M_green", "M_gold", "M_cream")), (x + R.uniform(-0.6, 0.6), y + R.uniform(-0.6, 0.6), ground_h(x, y) + s / 2), (s, s, s), bevel=0.02)

# ----------------------------------------------------------------------------------------------------------- moving props (exported separately, unbaked)
def props():
    def rotor():
        R = 5.0
        for s in (-1.0, 1.0):
            torus("M_iron", (s, 0, 0), R, 0.08, rot=Matrix.Rotation(math.pi / 2, 4, "Y"), group="ferris_rotor", seg=48)
            for k in range(12):
                a = k / 12 * math.pi * 2
                beam("M_iron", (s, 0, 0), (s, R * math.cos(a), R * math.sin(a)), 0.05, group="ferris_rotor")
        for k in range(48):
            a = k / 48 * math.pi * 2
            sphere(["M_bulb", "M_bulb_r", "M_bulb_g"][k % 3], (1.05, (R + 0.1) * math.cos(a), (R + 0.1) * math.sin(a)), 0.07, group="ferris_rotor", seg=6)
            sphere(["M_bulb", "M_bulb_r", "M_bulb_g"][k % 3], (-1.05, (R + 0.1) * math.cos(a), (R + 0.1) * math.sin(a)), 0.07, group="ferris_rotor", seg=6)
        cyl("M_brass", (0, 0, 0), 0.35, 0.5, Matrix.Translation((-0.25, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Y"), group="ferris_rotor", seg=16)
    rotor()
    # a gondola (instanced 12x, kept level): hangs below its pivot
    box("M_red", (0, 0, -1.1), (1.2, 1.0, 0.8), group="ferris_gondola", bevel=0.06)
    box("M_gold", (0, 0, -0.65), (1.3, 1.1, 0.06), group="ferris_gondola")
    beam("M_iron", (0, 0, 0), (0, 0, -0.7), 0.03, group="ferris_gondola")
    slab("M_red", [(-0.7, -0.6, -0.1), (0.7, -0.6, -0.1), (0.7, 0.6, -0.1), (-0.7, 0.6, -0.1)], 0.06, group="ferris_gondola")
    # carousel top
    for k in range(16):
        a0, a1 = k / 16 * math.pi * 2, (k + 1) / 16 * math.pi * 2
        bm = bmesh.new(); v = [bm.verts.new((4.3 * math.cos(a0), 4.3 * math.sin(a0), 3.3)), bm.verts.new((4.3 * math.cos(a1), 4.3 * math.sin(a1), 3.3)), bm.verts.new((0, 0, 4.6))]
        bm.faces.new(v); finish("canopy", bm, "M_canvas_r" if k % 2 == 0 else "M_canvas_w", "carousel_top")
    cyl("M_wood", (0, 0, 0), 3.9, 0.15, group="carousel_top", seg=48)
    cyl("M_brass", (0, 0, 0.15), 0.2, 3.2, group="carousel_top", seg=16)
    cyl("M_gold", (0, 0, 3.15), 4.32, 0.2, group="carousel_top", seg=48)
    for k in range(32):
        a = k / 32 * math.pi * 2
        sphere(["M_bulb", "M_bulb_r"][k % 2], (4.33 * math.cos(a), 4.33 * math.sin(a), 3.25), 0.06, group="carousel_top", seg=6)
    for k in range(8):
        a = k / 8 * math.pi * 2
        cyl("M_brass", (2.9 * math.cos(a), 2.9 * math.sin(a), 0.15), 0.04, 3.0, group="carousel_top", seg=8)
    # train: a steam locomotive and two carriages (along local +x)
    def loco():
        g = "train_loco"
        cyl("M_iron", (0, 0, 0), 0.65, 3.2, Matrix.Translation((-1.2, 0, 1.25)) @ Matrix.Rotation(math.pi / 2, 4, "Y"), group=g, seg=20)
        box("M_red", (-1.8, 0, 1.5), (1.6, 1.5, 1.8), group=g, bevel=0.05)
        box("M_iron", (-1.8, 0, 2.5), (1.9, 1.7, 0.12), group=g)
        cyl("M_iron", (1.4, 0, 1.6), 0.22, 1.0, group=g, seg=12, r2=0.32)
        sphere("M_brass", (0.6, 0, 1.95), 0.25, group=g, seg=12)
        box("M_iron", (0, 0, 0.45), (5.0, 1.4, 0.3), group=g)
        for xx in (-1.8, -0.4, 1.0):
            for s in (-0.72, 0.72): cyl("M_red", (0, 0, 0), 0.42, 0.12, Matrix.Translation((xx, s, 0.45)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Translation((0, 0, -0.06)), group=g, seg=16)
        box("M_gold", (2.1, 0, 0.7), (0.3, 1.3, 0.5), group=g)
        sphere("M_win", (2.15, 0, 1.6), 0.18, group=g, seg=10)
    loco()
    def car(g, col):
        box(col, (0, 0, 1.2), (3.6, 1.5, 1.4), group=g, bevel=0.05)
        box("M_gold", (0, 0, 1.95), (3.8, 1.6, 0.1), group=g)
        box("M_iron", (0, 0, 0.45), (3.8, 1.3, 0.25), group=g)
        for k in range(3): box("M_win", (-1.1 + k * 1.1, 0.76, 1.35), (0.7, 0.02, 0.5), group=g)
        for k in range(3): box("M_win", (-1.1 + k * 1.1, -0.76, 1.35), (0.7, 0.02, 0.5), group=g)
        for xx in (-1.3, 1.3):
            for s in (-0.66, 0.66): cyl("M_iron", (0, 0, 0), 0.32, 0.1, Matrix.Translation((xx, s, 0.35)) @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Translation((0, 0, -0.05)), group=g, seg=14)
    car("train_car", "M_green")
    snow_pine(0, 0, 1.0, M=Matrix(), group="pine", seed=3)
    # a sled
    for s in (-0.35, 0.35):
        beam("M_brass", (-0.8, s, 0.05), (0.8, s, 0.05), 0.03, group="sled")
        torus("M_brass", (0.8, s, 0.25), 0.2, 0.03, rot=Matrix.Rotation(math.pi / 2, 4, "X"), group="sled", seg=12)
    box("M_red", (0, 0, 0.28), (1.4, 0.8, 0.1), group="sled", bevel=0.03)
    # a target board
    cyl("M_canvas_w", (0, 0, 0), 0.45, 0.06, Matrix.Rotation(math.pi / 2, 4, "X"), group="target", seg=24)
    cyl("M_red", (0, 0, 0), 0.3, 0.065, Matrix.Rotation(math.pi / 2, 4, "X"), group="target", seg=24)
    cyl("M_canvas_w", (0, 0, 0), 0.16, 0.07, Matrix.Rotation(math.pi / 2, 4, "X"), group="target", seg=20)
    cyl("M_red", (0, 0, 0), 0.06, 0.075, Matrix.Rotation(math.pi / 2, 4, "X"), group="target", seg=16)
    # the Sack: a burlap sack overflowing with presents, centrepiece of the shop
    sphere("M_hay", (0, 0, 0.55), 0.6, group="sack", scale=(1.0, 1.0, 1.1), seg=18)
    cyl("M_hay", (0, 0, 1.05), 0.32, 0.35, group="sack", seg=14, r2=0.42)
    torus("M_gold", (0, 0, 1.05), 0.34, 0.04, group="sack", seg=18)
    for k, (dx, dy, dz, s) in enumerate(((0.1, 0.05, 1.45, 0.28), (-0.18, -0.1, 1.35, 0.24), (0.2, -0.18, 1.3, 0.2))):
        box(["M_red", "M_green", "M_gold"][k], (dx, dy, dz), (s, s, s), group="sack", bevel=0.02)
    # a gift box with ribbon (1 m)
    box("M_red", (0, 0, 0.5), (1, 1, 1), group="gift", bevel=0.015)
    box("M_gold", (0, 0, 0.5), (1.02, 0.14, 1.02), group="gift"); box("M_gold", (0, 0, 0.5), (0.14, 1.02, 1.02), group="gift")
    torus("M_gold", (0.12, 0, 1.08), 0.14, 0.035, rot=Matrix.Rotation(math.pi / 2, 4, "X"), group="gift", seg=16)
    torus("M_gold", (-0.12, 0, 1.08), 0.14, 0.035, rot=Matrix.Rotation(math.pi / 2, 4, "X"), group="gift", seg=16)
    # a gold ingot (for the factory conveyor)
    slab("M_gold", [(-0.3, -0.14, 0.18), (0.3, -0.14, 0.18), (0.3, 0.14, 0.18), (-0.3, 0.14, 0.18)], 0.18, group="ingot")
    # mine cart
    box("M_iron", (0, 0, 0.62), (1.05, 1.35, 0.7), group="cart", bevel=0.04)
    box("M_brass", (0, 0, 0.98), (1.1, 1.4, 0.06), group="cart")
    box("M_rock", (0, 0, 0.92), (0.95, 1.25, 0.12), group="cart")
    for sx in (-0.45, 0.45):
        for sy in (-0.45, 0.45): cyl("M_iron", (0, 0, 0), 0.18, 0.08, Matrix.Translation((sx, sy, 0.18)) @ Matrix.Rotation(math.pi / 2, 4, "Y") @ Matrix.Translation((0, 0, -0.04)), group="cart", seg=14)
    # bell
    cyl("M_brass", (0, 0, -1.2), 0.8, 1.1, group="bell", seg=32, r2=0.42)
    torus("M_brass", (0, 0, -1.2), 0.8, 0.07, group="bell", seg=32)
    box("M_iron", (0, 0, 0.05), (1.3, 0.15, 0.15), group="bell")
    # scale beam and a pan
    box("M_brass", (0, 0, 0), (5.0, 0.14, 0.2), group="scale_beam", bevel=0.02)
    sphere("M_brass", (0, 0, 0), 0.24, group="scale_beam", seg=14)
    for k in range(3):
        a = k * 2 * math.pi / 3
        beam("M_brass", (0, 0, 0), (0.3 * math.cos(a), 0.3 * math.sin(a), -1.5), 0.012, group="scale_pan", seg=4)
    cyl("M_brass", (0, 0, -1.62), 0.75, 0.12, group="scale_pan", seg=32, r2=0.6)

# ----------------------------------------------------------------------------------------------------------- build
t0 = time.time()
build_ground(); square(); toy_factory(); furnace(); bell_tower(); post_office(); workshop_and_scale()
townhouses(); carnival(); ice_rink(); market(); snowball_arena(); sled_hill(); stable_and_port(); krampus_cave()
holder_hill(); train_track(); decor()
for (x, y) in ((0, -16), (0, 16), (16, 0), (-16, 0), (0, -30), (0, 30), (-12, -36), (12, -36)):
    if not any(math.hypot(x - lx, -y - lz) < 3 for lx, _, lz in L["lamps"]): street_lamp(x + 4.2, y)
dress(); props()
print("modelled", round(time.time() - t0, 1), "s", {k: len(v) for k, v in GROUPS.items()}, "props", list(PROPS), flush=True)

# small or dense pieces take per-vertex baked light instead of lightmap texels
_DECO = ("Window_", "Door_", "Prop_", "Rock_", "text", "sph", "tor", "Roof_", "pine", "Corner_")
for _o in list(GROUPS["core"]):
    dims = _o.dimensions
    if _o.name.startswith(_DECO) or max(dims) < 1.6 or any(m and m.name.startswith(("M_bulb", "M_win", "M_fire", "M_cave")) for m in _o.data.materials):
        GROUPS["core"].remove(_o); GROUPS["deco"].append(_o)
for _g in ("core", "deco"): print("GROUP", _g, len(GROUPS[_g]), sum(len(o.data.polygons) for o in GROUPS[_g]), flush=True)
_fc = {}
for _o in GROUPS["core"]:
    _k = _o.name.split(".")[0]
    _k = _k if not _k[-1].isdigit() else _k.rstrip("0123456789_x")
    _fc[_k] = _fc.get(_k, 0) + len(_o.data.polygons)
print("FACES", sorted(_fc.items(), key=lambda kv: -kv[1])[:25], flush=True)
if "--stats" in ARGS: sys.exit(0)
# merge duplicate kit materials (MI_Plaster.001 -> MI_Plaster)
base = {}
for m in list(bpy.data.materials):
    k = m.name.split(".")[0]
    if k in base and m is not base[k]: m.user_remap(base[k])
    else: base.setdefault(k, m)

def join(name, objs):
    for o in SC.objects: o.select_set(False)
    objs = [o for o in objs if o.name in SC.objects]
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = name; ob.data.name = name
    return ob
STATIC = {k: join(k, v) for k, v in GROUPS.items() if v}
STATIC["ground"].visible_shadow = False  # prevent overlapping paving ribbons from blackening one another
PROPOBJ = {k: join("prop_" + k, v) for k, v in PROPS.items()}
for o in PROPOBJ.values(): o.hide_render = True

# sky
world = bpy.data.worlds.new("sky"); SC.world = world; world.use_nodes = True
bg = world.node_tree.nodes["Background"]
sun = bpy.data.lights.new("sun", "SUN"); so = bpy.data.objects.new("sun", sun); SC.collection.objects.link(so)
def setup(mode):
    for o in LIGHTS["night"]: o.hide_render = mode != "night"
    for o in LIGHTS["day"]: o.hide_render = mode != "day"
    for nm, k in (("M_win", 1), ("M_bulb", 1), ("M_bulb_r", 1), ("M_bulb_g", 1), ("M_fire", 1), ("M_cave", 1)):
        b = MATS[nm].node_tree.nodes.get("Principled BSDF")
        b.inputs["Emission Strength"].default_value = MATS[nm]["_e"] * (1.0 if mode == "night" else 0.06) if "_e" in MATS[nm] else b.inputs["Emission Strength"].default_value
    if mode == "day":
        bg.inputs["Color"].default_value = (0.39, 0.54, 0.79, 1); bg.inputs["Strength"].default_value = 0.94
        sun.energy = 3.8; sun.color = (1.0, 0.83, 0.66); sun.angle = math.radians(2.5); so.rotation_euler = (math.radians(58), 0, math.radians(38))
    else:
        bg.inputs["Color"].default_value = (0.025, 0.043, 0.095, 1); bg.inputs["Strength"].default_value = 2.4
        sun.energy = 0.18; sun.color = (0.62, 0.72, 1.0); sun.angle = math.radians(8); so.rotation_euler = (math.radians(40), 0, math.radians(-40))
for nm in ("M_win", "M_bulb", "M_bulb_r", "M_bulb_g", "M_fire", "M_cave"):
    MATS[nm]["_e"] = MATS[nm].node_tree.nodes.get("Principled BSDF").inputs["Emission Strength"].default_value

json.dump(L, open(os.path.join(OUT, "layout.json"), "w"))

if PREVIEW:
    setup("day")
    SC.render.engine = "BLENDER_EEVEE"; SC.render.resolution_x, SC.render.resolution_y = 1280, 720; SC.view_settings.view_transform = "AgX"
    cam = bpy.data.cameras.new("c"); cam.lens = 28; co = bpy.data.objects.new("c", cam); SC.collection.objects.link(co); SC.camera = co
    pv = os.path.join(HERE, "preview3"); os.makedirs(pv, exist_ok=True)
    for k, (p, t) in {"hill": ((30, -24, 6), (44, -40, 3)), "aerial": ((0, -95, 70), (0, 0, 0)), "square": ((0, -28, 6), (0, 10, 4)), "market": ((0, -12, 3.5), (0, -40, 2)), "carnival": ((18, -2, 4), (44, 2, 5)), "street": ((-6, -10, 1.8), (-20, 10, 2.5))}.items():
        co.location = p; co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
        SC.render.filepath = os.path.join(pv, k + ".jpg"); SC.render.image_settings.file_format = "JPEG"
        bpy.ops.render.render(write_still=True)
    sys.exit(0)

# ----------------------------------------------------------------------------------------------------------- bake (UV1 = lightmap)
SC.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for dev in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = dev; prefs.get_devices()
        if any(d.type == dev for d in prefs.devices): break
    except TypeError: continue
for d in prefs.devices: d.use = d.type != "CPU"
SC.cycles.device = "GPU"; SC.cycles.samples = SAMPLES; SC.cycles.use_denoising = False
SC.cycles.max_bounces = 5; SC.cycles.diffuse_bounces = 3
SC.render.bake.margin = 6

def uvfill(me, name):
    lay = me.uv_layers[name]; n = len(me.loops)
    uv = np.empty(n * 2, dtype=np.float32); lay.data.foreach_get("uv", uv); uv = uv.reshape(n, 2)
    tot = 0.0
    for p in me.polygons:
        idx = list(p.loop_indices); q = uv[idx]
        tot += abs(np.dot(q[:, 0], np.roll(q[:, 1], -1)) - np.dot(q[:, 1], np.roll(q[:, 0], -1))) / 2
    return round(float(tot), 4), [round(float(x), 3) for x in (uv.min(0).tolist() + uv.max(0).tolist())]

def keep_first_uv(me):
    while len(me.uv_layers) > 1: me.uv_layers.remove(me.uv_layers[-1])
    if me.uv_layers: me.uv_layers[0].name = "UVMap"

def lm_uv(ob):
    me = ob.data
    keep_first_uv(me)
    if not me.uv_layers: me.uv_layers.new(name="UVMap")
    uv0 = me.uv_layers[0]
    lm = me.uv_layers.new(name="lightmap")
    me.uv_layers.active = lm
    for o in SC.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0006, area_weight=1.0, correct_aspect=True, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode="OBJECT"); print("UVSTEP", ob.name, uvfill(me, "lightmap"), flush=True)
    uv0.active_render = True

def bake(name, ob, res):
    img = bpy.data.images.new("LM_" + name, res, res, float_buffer=True, alpha=False)
    for m in ob.data.materials:
        if not m or not m.node_tree: continue
        nt = m.node_tree
        n = nt.nodes.get("BAKE") or nt.nodes.new("ShaderNodeTexImage"); n.name = "BAKE"; n.image = img
        for x in nt.nodes: x.select = False
        n.select = True; nt.nodes.active = n
    for o in SC.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.active = ob.data.uv_layers["lightmap"]
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=6, use_clear=True)
    px = np.array(img.pixels[:], dtype=np.float32).reshape(res, res, 4)[:, :, :3]
    lum = px.mean(axis=2) + 1e-4; acc = np.zeros_like(px); wsum = np.zeros_like(lum)
    R_ = 3 if name.endswith("night") else 2
    for dy in range(-R_, R_ + 1):
        for dx in range(-R_, R_ + 1):
            sh = np.roll(np.roll(px, dy, 0), dx, 1); ls = np.roll(np.roll(lum, dy, 0), dx, 1)
            w = np.exp(-((ls - lum) / (0.22 * lum + 0.01)) ** 2) * math.exp(-(dx * dx + dy * dy) / (2 * 1.6 ** 2))
            acc += sh * w[:, :, None]; wsum += w
    px = acc / wsum[:, :, None]
    scale = float(np.percentile(px, 99.6)) * 1.15 + 1e-6
    enc = np.clip(px / scale, 0, 1) ** (1 / 2.2)
    out = np.ones((res, res, 4), dtype=np.float32); out[:, :, :3] = np.clip(enc + (np.random.rand(*enc.shape).astype(np.float32) - 0.5) / 255.0, 0, 1)
    png = bpy.data.images.new("PNG_" + name, res, res, alpha=False); png.pixels = out.ravel()
    png.filepath_raw = os.path.join(OUT, "lm_" + name + ".png"); png.file_format = "PNG"; png.save()
    ob.data.uv_layers["UVMap"].active = True if "UVMap" in ob.data.uv_layers else False
    return scale

def bake_vc(ob, mode):
    """Bake light into a float colour attribute per face corner, normalised; returns the scale."""
    me = ob.data
    tmp = me.color_attributes.get("tmp") or me.color_attributes.new("tmp", "FLOAT_COLOR", "CORNER")
    me.color_attributes.active_color = tmp
    for o in SC.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS", use_clear=True)
    n = len(tmp.data); arr = np.empty(n * 4, dtype=np.float32); tmp.data.foreach_get("color", arr)
    arr = arr.reshape(n, 4)
    scale = float(np.percentile(arr[:, :3], 99.6)) * 1.15 + 1e-6
    arr[:, :3] = np.clip(arr[:, :3] / scale, 0, 1); arr[:, 3] = 1
    out = me.color_attributes.get("vc_" + mode) or me.color_attributes.new("vc_" + mode, "FLOAT_COLOR", "CORNER")
    out.data.foreach_set("color", arr.ravel())
    return scale

DECO = STATIC.pop("deco", None)
if DECO:
    keep_first_uv(DECO.data)
    DECO.data.color_attributes.new("vc_day", "FLOAT_COLOR", "CORNER"); DECO.data.color_attributes.new("vc_night", "FLOAT_COLOR", "CORNER")
for ob in STATIC.values(): lm_uv(ob)
if "--uvtest" in ARGS: sys.exit(0)
scales = {}
RESF = {"core": RES * 2, "ground": RES}
if not EXPORT_ONLY:
    for mode in ("day", "night"):
        setup(mode)
        for name, ob in STATIC.items():
            t = time.time()
            scales[f"{name}_{mode}"] = bake(f"{name}_{mode}", ob, RESF.get(name, RES))
            print("baked", name, mode, round(time.time() - t, 1), "s", flush=True)
        if DECO:
            t = time.time(); scales[f"deco_{mode}"] = bake_vc(DECO, mode)
            print("baked deco", mode, round(time.time() - t, 1), "s", flush=True)
    json.dump(scales, open(os.path.join(OUT, "lightmaps.json"), "w"), indent=1)
if DECO:
    a = DECO.data.color_attributes.get("tmp")
    if a: DECO.data.color_attributes.remove(a)
    DECO.data.color_attributes.active_color = DECO.data.color_attributes["vc_day"]
    STATIC["deco"] = DECO

for m in bpy.data.materials:
    n = m.node_tree.nodes.get("BAKE") if m.node_tree else None
    if n: m.node_tree.nodes.remove(n)
for o in SC.objects: o.select_set(o.name in [x.name for x in STATIC.values()])
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "town.glb"), export_format="GLB", use_selection=True, export_texcoords=True,
                          export_normals=True, export_materials="EXPORT", export_image_format="AUTO", export_apply=True, export_lights=False,
                          export_vertex_color="ACTIVE", export_all_vertex_colors=True)
for o in SC.objects: o.select_set(o.name in [p.name for p in PROPOBJ.values()])
for o in PROPOBJ.values(): o.hide_render = False
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "props.glb"), export_format="GLB", use_selection=True, export_materials="EXPORT", export_apply=True)
print("done", round(time.time() - t0, 1), "s", flush=True)
