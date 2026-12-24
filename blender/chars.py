"""HO HO HOLD: the cast, built from Quaternius CC0 kits (Universal Base Characters + Modular Character Outfits) on one rig.

Run:  blender -b -P chars.py -- [--only santa]
Writes ../public/game/chars/<name>.glb (skinned mesh + armature, no animation) and ../public/game/anims.glb (the armature with the
animation clips the game uses, from Universal Animation Library 1 + 2). Every character shares the 65-bone UE-style rig, so the
clips play on all of them by bone name.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "game"))
TMP = os.environ.get("NP_ASSETS") or os.path.join(os.environ.get("TEMP", "/tmp"), "np_assets")
OUT = os.environ.get("NP_CHAR_OUT",OUT)
UBC = os.path.join(TMP, "x_ubc", "Universal Base Characters[Standard]")
OUTF = os.path.join(TMP, "x_modular-character-outfits-fantasy_21360543", "Modular Character Outfits - Fantasy[Standard]", "Exports", "glTF (Godot-Unreal)")
UAL1 = os.path.join(TMP, "x_ual1", "Universal Animation Library[Standard]", "Unreal-Godot", "UAL1_Standard.glb")
UAL2 = os.path.join(TMP, "x_universal-animation-library-2_17958478", "Universal Animation Library 2[Standard]", "Unreal-Godot", "UAL2_Standard.glb")
TEXD = os.path.join(HERE, "chartex")
os.makedirs(os.path.join(OUT, "chars"), exist_ok=True)
os.makedirs(TEXD, exist_ok=True)
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ONLY = ARGS[ARGS.index("--only") + 1] if "--only" in ARGS else None

CLIPS = [
    "Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Jump_Start", "Jump_Loop", "Jump_Land", "Push_Loop", "PickUp_Table",
    "Interact", "Dance_Loop", "Idle_Talking_Loop", "Sitting_Idle_Loop", "Hit_Chest", "Roll", "Walk_Formal_Loop", "Crouch_Idle_Loop",
    "OverhandThrow", "Walk_Carry_Loop", "Chest_Open", "Idle_Lantern_Loop", "Consume", "Yes", "Idle_FoldArms_Loop", "Slide_Loop",
    "Slide_Start", "Slide_Exit", "Hit_Knockback", "Farm_Harvest", "Zombie_Walk_Fwd_Loop", "Idle_No_Loop",
]


# ----------------------------------------------------------------------------------------------------------- helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def imp(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    for o in list(new):
        if o.type == "MESH" and o.name.startswith("Icosphere"):
            new.remove(o)
            bpy.data.objects.remove(o)
    return new


def recolor(src, dst, fn):
    """Load a PNG, run fn(rgb float array HxWx3) -> rgb, save PNG."""
    if os.path.exists(dst):
        return dst
    im = bpy.data.images.load(src)
    w, h = im.size
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
    px[:, :, :3] = np.clip(fn(px[:, :, :3]), 0, 1)
    out = bpy.data.images.new(os.path.basename(dst), w, h, alpha=True)
    out.pixels = px.ravel()
    out.filepath_raw = dst
    out.file_format = "PNG"
    out.save()
    bpy.data.images.remove(im)
    bpy.data.images.remove(out)
    return dst


def rgb2hsv(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    mx, mn = c.max(-1), c.min(-1)
    d = mx - mn + 1e-6
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6.0
    s = np.where(mx > 0, (mx - mn) / (mx + 1e-6), 0)
    return h, s, mx


def hsv2rgb(h, s, v):
    i = np.floor(h * 6) % 6
    f = h * 6 - np.floor(h * 6)
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    out = np.zeros(h.shape + (3,), np.float32)
    for k, (a, b, c) in enumerate(((v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q))):
        m = i == k
        out[m] = np.stack([a[m], b[m], c[m]], -1)
    return out


def green_to_red(c):
    """Santa: the Ranger's greens become a deep Christmas red; leathers and metals stay."""
    h, s, v = rgb2hsv(c)
    green = (h > 0.17) & (h < 0.5) & (s > 0.18)
    h2 = np.where(green, 0.995, h)
    s2 = np.where(green, np.clip(s * 1.25, 0, 0.92), s)
    v2 = np.where(green, np.clip(v * 1.15, 0, 1), v)
    return hsv2rgb(h2, s2, v2)


def santa_fn(c):
    h, s, v = rgb2hsv(c)
    green = (h > 0.17) & (h < 0.5) & (s > 0.18)
    brown = (h < 0.14) & (s > 0.2) & ~green
    cloth = brown & (v > 0.3)            # the quilted coat: red like the rest of the coat
    belt = brown & ~cloth                # straps and boots: black leather
    steel = (s < 0.2) & (v > 0.35)
    red = green | cloth
    h2 = np.where(red, 0.995, np.where(steel, 0.11, h))
    s2 = np.where(red, np.clip(np.maximum(s, 0.55) * 1.2, 0, 0.9), np.where(belt, s * 0.25, np.where(steel, 0.62, s)))
    v2 = np.where(green, np.clip(v * 1.2, 0, 1), np.where(cloth, np.clip(v * 0.85, 0, 1), np.where(belt, v * 0.28, np.where(steel, np.clip(v * 1.05, 0, 1), v))))
    return hsv2rgb(h2, s2, v2)


def darken(c):
    """Krampus: soot-black cloth, a little warmth left in the leather."""
    h, s, v = rgb2hsv(c)
    return hsv2rgb(h, s * 0.55, v * 0.32)


def to_white(c):
    """Santa's hair and beard: snow white with a little warmth."""
    v = c.mean(-1, keepdims=True)
    return np.clip(0.72 + v * 0.35, 0, 1) * np.array([1.0, 0.98, 0.95], np.float32)


def winter_coat(hue):
    def fn(c):
        h, s, v = rgb2hsv(c)
        cloth = (s > 0.15) & (v > 0.12)
        return hsv2rgb(np.where(cloth, hue, h), np.where(cloth, np.clip(s * 1.2, 0, 0.8), s), v)
    return fn


def set_base_color(obj, png):
    for slot in obj.material_slots:
        m = slot.material
        if not m or not m.node_tree:
            continue
        m = m.copy()
        slot.material = m
        for n in m.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image and ("BaseColor" in n.image.name or "Base" in n.image.name or "Hair" in n.image.name):
                n.image = bpy.data.images.load(png, check_existing=True)


def keep_head_only(body, arm, keep_hands):
    """Delete the body under the outfit: keep vertices weighted to the head/neck (and the hands if the outfit has none)."""
    keep = {"Head", "neck_01"}
    if keep_hands:
        keep |= {b.name for b in arm.data.bones if any(k in b.name for k in ("lowerarm", "hand", "index", "middle", "pinky", "ring", "thumb"))}
    names = {g.index: g.name for g in body.vertex_groups}
    bm = bmesh.new()
    bm.from_mesh(body.data)
    dl = bm.verts.layers.deform.active
    kill = []
    for v in bm.verts:
        w = v[dl]
        if not w:
            continue
        top = max(w.items(), key=lambda kv: kv[1])[0]
        if names.get(top) not in keep:
            kill.append(v)
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    bm.to_mesh(body.data)
    bm.free()


def bone_parent(obj, arm, bone):
    mw = obj.matrix_world.copy()
    obj.parent = arm
    obj.parent_type = "BONE"
    obj.parent_bone = bone
    bpy.context.view_layer.update()
    obj.matrix_world = mw


def bone_head(arm, bone):
    return arm.matrix_world @ arm.data.bones[bone].head_local


def mk_mat(name, color, rough=0.6, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def mesh_obj(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for f in me.polygons:
        f.use_smooth = True
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def cone(name, mat, base, r0, r1, h, seg=24, axis=Vector((0, 0, 1))):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r0, radius2=r1, depth=h)
    bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    rot = axis.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(base) @ rot, verts=bm.verts)
    return mesh_obj(name, bm, mat)


def ring(name, mat, center, R, r, axis=Vector((0, 0, 1)), seg=28, sx=1.0, sy=1.0):
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        row = []
        for j in range(10):
            b = 2 * math.pi * j / 10
            row.append(bm.verts.new((((R + r * math.cos(b)) * math.cos(a)) * sx, ((R + r * math.cos(b)) * math.sin(a)) * sy, r * math.sin(b))))
        rings.append(row)
    for i in range(seg):
        for j in range(10):
            bm.faces.new((rings[i][j], rings[(i + 1) % seg][j], rings[(i + 1) % seg][(j + 1) % 10], rings[i][(j + 1) % 10]))
    rot = axis.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation(center) @ rot, verts=bm.verts)
    return mesh_obj(name, bm, mat)


def ball(name, mat, c, r, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=10, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    return mesh_obj(name, bm, mat)


def head_frame(arm):
    """Head top and forward (rest pose): forward = -Y in Blender for these imports (glTF +Z forward)."""
    hp = bone_head(arm, "Head")
    return hp


# ----------------------------------------------------------------------------------------------------------- accessories
def santa_hat(arm):
    red = mk_mat("Acc_Red", (0.45, 0.02, 0.02), 0.65)
    fur = mk_mat("Acc_Fur", (0.92, 0.9, 0.86), 0.95)
    h = bone_head(arm, "Head")
    top = h + Vector((0, 0.0, 0.17))
    parts = [
        ring("hat_band", fur, top, 0.105, 0.035, sx=1.0, sy=1.08),
        cone("hat_cone", red, top + Vector((0, 0, 0.01)), 0.108, 0.02, 0.3, axis=Vector((0, 0.45, 1))),
        ball("hat_pom", fur, top + Vector((0, 0.14, 0.3)), 0.045),
    ]
    for p in parts:
        bone_parent(p, arm, "Head")


def santa_belly(arm):
    """a round belly under the coat, a black belt and a gold buckle, riding on the spine"""
    red = mk_mat("Acc_Red", (0.45, 0.02, 0.02), 0.65)
    black = mk_mat("Acc_Belt", (0.02, 0.018, 0.016), 0.4)
    gold = mk_mat("Acc_Gold", (0.95, 0.72, 0.3), 0.25, 1.0)
    s1 = bone_head(arm, "spine_01"); s2 = bone_head(arm, "spine_02")
    c = s1.lerp(s2, 0.5) + Vector((0, -0.075, -0.01))
    belly = ball("belly", red, c, 0.165, scale=(1.12, 0.95, 1.08))
    belt = ball("belt", black, c + Vector((0, 0, -0.035)), 0.172, scale=(1.13, 0.97, 0.2))
    buckle = cone("buckle", gold, c + Vector((0, -0.163, -0.035)), 0.05, 0.05, 0.022, seg=4, axis=Vector((0, -1, 0)))
    hole = cone("buckle_in", black, c + Vector((0, -0.18, -0.035)), 0.028, 0.028, 0.008, seg=4, axis=Vector((0, -1, 0)))
    for o in (belly, belt, buckle, hole):
        bone_parent(o, arm, "spine_01")


def fur_trims(arm):
    fur = mk_mat("Acc_Fur", (0.92, 0.9, 0.86), 0.95)
    for side in ("l", "r"):
        a = bone_head(arm, "lowerarm_" + side)
        b = bone_head(arm, "hand_" + side)
        o = ring("cuff_" + side, fur, a.lerp(b, 0.78), 0.05, 0.03, axis=(b - a))
        bone_parent(o, arm, "lowerarm_" + side)
    p = bone_head(arm, "pelvis")
    hem = ring("hem", fur, p + Vector((0, 0.0, -0.05)), 0.19, 0.045, sx=1.05, sy=0.86)
    bone_parent(hem, arm, "pelvis")
    n = bone_head(arm, "neck_01")
    collar = ring("collar", fur, n + Vector((0, 0.0, -0.02)), 0.085, 0.04, sx=1.15, sy=1.0)
    bone_parent(collar, arm, "spine_03")


def horns(arm):
    horn = mk_mat("Acc_Horn", (0.22, 0.17, 0.12), 0.45)
    h = bone_head(arm, "Head")
    for s in (-1, 1):
        base = h + Vector((s * 0.07, 0.0, 0.16))
        segs = []
        prev = base
        for k in range(1, 5):
            t = k / 4
            p = base + Vector((s * 0.12 * t, 0.06 * t, 0.2 * t - 0.06 * t * t))
            segs.append(cone("horn", horn, prev, 0.03 * (1.15 - t * 0.7), 0.03 * (1.15 - t * 0.9), (p - prev).length, seg=10, axis=p - prev))
            prev = p
        for o in segs:
            bone_parent(o, arm, "Head")


def elf_ears(arm):
    skin = mk_mat("Acc_Skin", (0.78, 0.55, 0.43), 0.5)
    h = bone_head(arm, "Head")
    for s in (-1, 1):
        o = cone("ear", skin, h + Vector((s * 0.075, 0.01, 0.075)), 0.022, 0.003, 0.07, seg=10, axis=Vector((s, 0.15, 0.55)))
        bone_parent(o, arm, "Head")


# ----------------------------------------------------------------------------------------------------------- build one character
def build(name, base, outfit, tex=None, hair=None, hair_tex=None, acc=(), scale=1.0, skin=None, drop=()):
    reset()
    body_path = os.path.join(UBC, "Base Characters", "Godot - UE", f"Superhero_{base}_FullBody.gltf")
    objs = imp(body_path)
    arm = next(o for o in objs if o.type == "ARMATURE")
    arm.name = "Armature"
    body = max((o for o in objs if o.type == "MESH"), key=lambda o: len(o.data.vertices))
    out = imp(os.path.join(OUTF, "Outfits", outfit + ".gltf"))
    oarm = next(o for o in out if o.type == "ARMATURE")
    parts = [o for o in out if o.type == "MESH"]
    for p in list(parts):
        if any(d in p.name for d in drop):
            parts.remove(p)
            bpy.data.objects.remove(p)
    # The kit declares the entire skeleton even on a short sleeve.
    # Only remove the base hands if the outfit actually has weighted fingers.
    has_hands = any(
        g.weight > 0.01 and p.vertex_groups[g.group].name.startswith("index_")
        for p in parts for v in p.data.vertices for g in v.groups
    )
    keep_head_only(body, arm, keep_hands=not has_hands)
    # move the outfit onto the base armature (same bone names), drop the outfit's own armature
    for p in parts:
        mw = p.matrix_world.copy()
        p.parent = arm
        p.matrix_world = mw
        for m in p.modifiers:
            if m.type == "ARMATURE":
                m.object = arm
        if tex:
            set_base_color(p, tex)
    # the base body's "Size" shape key must match the outfit's (outfits are authored for Size = 0 unless they carry the key)
    bpy.data.objects.remove(oarm)
    if hair:
        hp = os.path.join(UBC, "Hairstyles", "Rigged to Head Bone", "glTF (Godot -Unreal)", hair + ".gltf")
        for o in imp(hp):
            if o.type == "ARMATURE":
                bpy.data.objects.remove(o)
                continue
            mw = o.matrix_world.copy()
            if o.parent_type == "BONE" or any(m.type == "ARMATURE" for m in o.modifiers):
                for m in o.modifiers:
                    if m.type == "ARMATURE":
                        m.object = arm
                o.parent = arm
                o.matrix_world = mw
            else:
                bone_parent(o, arm, "Head")
            if hair_tex:
                set_base_color(o, hair_tex)
    if skin:
        set_base_color(body, skin)
    for a in acc:
        a(arm)
    if scale != 1.0:
        arm.scale = (scale, scale, scale)
    # export: armature + every mesh, no animation
    for o in bpy.context.scene.objects:
        o.select_set(o.type in ("ARMATURE", "MESH"))
    path = os.path.join(OUT, "chars", name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_animations=False, export_skins=True,
                              export_morph=False, export_apply=False, export_materials="EXPORT", export_image_format="AUTO",
                              export_draco_mesh_compression_enable=False)
    print("CHAR", name, round(os.path.getsize(path) / 1e6, 2), "MB", flush=True)


def anims():
    reset()
    for p in (UAL1, UAL2):
        bpy.ops.import_scene.gltf(filepath=p)
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    keep = arms[0]
    for o in list(bpy.data.objects):
        if o is not keep:
            bpy.data.objects.remove(o)
    for a in list(bpy.data.actions):
        base = a.name.split(".")[0]
        if base not in CLIPS or (a.name != base and bpy.data.actions.get(base)):
            bpy.data.actions.remove(a)
    keep.animation_data_create()
    for a in bpy.data.actions:
        a.use_fake_user = True
        tr = keep.animation_data.nla_tracks.new()
        tr.name = a.name
        tr.strips.new(a.name, 0, a)
    keep.select_set(True)
    path = os.path.join(OUT, "anims.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_animations=True, export_animation_mode="NLA_TRACKS",
                              export_skins=True, export_force_sampling=True, export_optimize_animation_size=True)
    print("ANIMS", len(bpy.data.actions), [a.name for a in bpy.data.actions], round(os.path.getsize(path) / 1e6, 2), "MB", flush=True)


# ----------------------------------------------------------------------------------------------------------- the cast
O = os.path.join(OUTF, "Outfits")
P = os.path.join(TMP, "x_modular-character-outfits-fantasy_21360543", "Modular Character Outfits - Fantasy[Standard]", "Textures")
HAIRTEX = os.path.join(UBC, "Hairstyles", "Textures")
ranger = os.path.join(O, "T_Ranger_BaseColor.png")
peasant = os.path.join(O, "T_Peasant_BaseColor.png")
peasant2 = os.path.join(P, "Peasant", "T_Peasant_2_BaseColor.png")
peasant3 = os.path.join(P, "Peasant", "T_Peasant_3_BaseColor.png")
ranger2 = os.path.join(P, "Ranger", "T_Ranger_2_BaseColor.png")
hair_src = next((os.path.join(HAIRTEX, f) for f in os.listdir(HAIRTEX) if "BaseColor" in f), None) if os.path.isdir(HAIRTEX) else None

CAST = {
    "santa": lambda: build("santa", "Male", "Male_Ranger", tex=recolor(ranger, os.path.join(TEXD, "santa3.png"), santa_fn), drop=("Hood", "Pauldron", "Bracer", "KneePads"),
                           hair="Hair_Beard", hair_tex=recolor(hair_src, os.path.join(TEXD, "white_hair.png"), to_white) if hair_src else None,
                           acc=(santa_hat, fur_trims, santa_belly)),
    "elf": lambda: build("elf", "Female", "Female_Ranger", tex=ranger, hair="Hair_Buns", acc=(elf_ears,), scale=0.78, drop=("Pauldron",)),
    "elf2": lambda: build("elf2", "Male", "Male_Ranger", tex=ranger2 if os.path.exists(ranger2) else ranger, hair="Hair_Buzzed", acc=(elf_ears,), scale=0.74, drop=("Pauldron", "Hood")),
    "man": lambda: build("man", "Male", "Male_Peasant", tex=peasant, hair="Hair_SimpleParted"),
    "man2": lambda: build("man2", "Male", "Male_Peasant", tex=recolor(peasant2 if os.path.exists(peasant2) else peasant, os.path.join(TEXD, "coat_navy.png"), winter_coat(0.6)), hair="Hair_Beard"),
    "woman": lambda: build("woman", "Female", "Female_Peasant", tex=peasant3 if os.path.exists(peasant3) else peasant, hair="Hair_Long"),
    "woman2": lambda: build("woman2", "Female", "Female_Peasant", tex=recolor(peasant, os.path.join(TEXD, "coat_berry.png"), winter_coat(0.97)), hair="Hair_Buns"),
    "kid": lambda: build("kid", "Male", "Male_Peasant", tex=recolor(peasant, os.path.join(TEXD, "coat_green.png"), winter_coat(0.38)), hair="Hair_Buzzed", scale=0.66),
    "krampus": lambda: build("krampus", "Male", "Male_Peasant", tex=recolor(peasant, os.path.join(TEXD, "krampus.png"), darken), hair="Hair_Long", acc=(horns,), scale=1.12),
}

if ONLY == "villagers":
    for k in ("man", "woman", "man2", "woman2", "kid", "krampus"):
        CAST[k]()
elif ONLY == "anims":
    anims()
elif ONLY:
    CAST[ONLY]()
else:
    for k, f in CAST.items():
        f()
    anims()
