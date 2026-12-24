"""Reindeer for HO HO HOLD from Quaternius' CC0 Horse (Lowpoly Animated Animals): reindeer-brown coat, a slimmer neck,
branched antlers on the head bone, a cream chest tuft, scaled to a real reindeer (~2 m long). Keeps Run/Walk/Idle.
Run: blender -b <Horse.blend> -P reindeer.py -- [--preview]
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "game", "chars", "reindeer.glb"))
PREVIEW = "--preview" in sys.argv

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH")
for m in bpy.data.materials:
    b = m.node_tree.nodes.get("Principled BSDF") if m.node_tree else None
    if not b: continue
    c = b.inputs["Base Color"].default_value
    if c[0] > 0.1:  # the coat
        b.inputs["Base Color"].default_value = (0.20, 0.11, 0.06, 1); b.inputs["Roughness"].default_value = 0.8
        m.name = "R_coat"
    else:
        b.inputs["Base Color"].default_value = (0.035, 0.025, 0.02, 1); m.name = "R_dark"

def mat(name, col, rough=0.6):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Roughness"].default_value = rough
    return m
antler_m = mat("R_antler", (0.55, 0.45, 0.32), 0.55)
cream_m = mat("R_cream", (0.78, 0.72, 0.62), 0.9)

bpy.context.view_layer.update()
pose_head = arm.pose.bones["Head"]
head_mat = arm.matrix_world @ pose_head.matrix
H = head_mat.translation.copy()
up = Vector((0, 0, 1)); fwd = Vector((0, -1, 0))  # the horse faces -Y in its blend
L = body.dimensions.y  # body length in blend units
s = L / 9.24

def tube(bm, pts, r0, r1):
    """a tapered tube through a polyline of points"""
    rings = []
    for i, p in enumerate(pts):
        t = i / (len(pts) - 1); r = r0 + (r1 - r0) * t
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = d.orthogonal().normalized(); b = d.cross(a)
        rings.append([bm.verts.new(p + (a * math.cos(k / 6 * 2 * math.pi) + b * math.sin(k / 6 * 2 * math.pi)) * r) for k in range(6)])
    for i in range(len(rings) - 1):
        for k in range(6):
            bm.faces.new((rings[i][k], rings[i][(k + 1) % 6], rings[i + 1][(k + 1) % 6], rings[i + 1][k]))
    tip = bm.verts.new(pts[-1] + (pts[-1] - pts[-2]).normalized() * r1 * 2)
    for k in range(6): bm.faces.new((rings[-1][k], rings[-1][(k + 1) % 6], tip))

bm = bmesh.new()
for side in (-1, 1):
    base = H + Vector((side * 0.22 * s, -0.55 * s, 0.45 * s))
    q = 0.62
    beam = [base + Vector((side * x * s * q, y * s * q, z * s * q)) for x, y, z in ((0, 0, 0), (0.35, 0.35, 0.9), (0.6, 0.9, 1.7), (0.55, 1.6, 2.4), (0.3, 2.2, 2.9))]
    tube(bm, beam, 0.11 * s, 0.04 * s)
    for k, (bi, dx, dy, dz) in enumerate(((1, 0.15, -0.55, 0.65), (2, 0.25, -0.5, 0.75), (3, 0.1, -0.35, 0.8))):
        o = beam[bi]
        tube(bm, [o, o + Vector((side * dx * 0.5 * s * q, dy * 0.5 * s * q, dz * 0.5 * s * q)), o + Vector((side * dx * s * q, dy * s * q, dz * s * q))], 0.06 * s, 0.025 * s)
    # a brow tine forward over the face
    o = beam[1]
    tube(bm, [o, o + Vector((side * 0.05 * s * q, -0.5 * s * q, 0.25 * s * q)), o + Vector((0, -0.95 * s * q, 0.2 * s * q))], 0.05 * s, 0.025 * s)
me = bpy.data.meshes.new("antlers"); bm.to_mesh(me); bm.free()
me.materials.append(antler_m)
ant = bpy.data.objects.new("antlers", me); bpy.context.collection.objects.link(ant)
# a cream chest tuft
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.6 * s)
bmesh.ops.scale(bm, vec=(0.9, 0.5, 1.2), verts=bm.verts)
chest = arm.matrix_world @ arm.pose.bones["Shoulders"].matrix
bmesh.ops.translate(bm, vec=chest.translation + Vector((0, -0.9 * s, -0.6 * s)), verts=bm.verts)
me2 = bpy.data.meshes.new("tuft"); bm.to_mesh(me2); bm.free(); me2.materials.append(cream_m)
tuft = bpy.data.objects.new("tuft", me2); bpy.context.collection.objects.link(tuft)

def parent_to_bone(ob, bone):
    mw = ob.matrix_world.copy()
    ob.parent = arm; ob.parent_type = "BONE"; ob.parent_bone = bone
    bpy.context.view_layer.update()
    ob.matrix_world = mw
parent_to_bone(ant, "Head"); parent_to_bone(tuft, "Shoulders")

# slimmer, reindeer proportions: scale the whole rig to ~2.0 m nose to tail
k = 2.0 / L
arm.scale = (arm.scale[0] * k, arm.scale[1] * k, arm.scale[2] * k)
bpy.context.view_layer.update()
for o in (arm,):
    o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True, properties=False) if False else None

if PREVIEW:
    sc = bpy.context.scene
    act = bpy.data.actions.get("Run")
    if act:
        arm.animation_data_create(); arm.animation_data.action = act; sc.frame_set(6)
    sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x, sc.render.resolution_y = 900, 700
    cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
    co.location = (3.2, -2.6, 1.6); co.rotation_euler = (Vector((0, 0, 0.9)) - co.location).to_track_quat("-Z", "Y").to_euler()
    li = bpy.data.lights.new("s", "SUN"); li.energy = 3; lo = bpy.data.objects.new("s", li); sc.collection.objects.link(lo); lo.rotation_euler = (0.8, 0.2, 0.6)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.5, 0.55, 0.62, 1)
    sc.render.filepath = os.path.join(HERE, "preview_reindeer.jpg"); sc.render.image_settings.file_format = "JPEG"
    bpy.ops.render.render(write_still=True)
    sys.exit(0)

for o in bpy.data.objects: o.select_set(o in (arm, body, ant, tuft))
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_animations=True, export_animation_mode="ACTIONS",
                          export_skins=True, export_image_format="AUTO", export_apply=False)
print("wrote", OUT)
