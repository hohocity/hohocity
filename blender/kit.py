"""Pack the Quaternius Medieval Village MegaKit pieces and Stylized Nature pines the town uses into one GLB (CC0).

Run: blender -b -P kit.py
Writes ../public/game/kit.glb: one top-level node per piece, named after it, at the origin, sharing textures (WebP).
The town is assembled from these at runtime (instanced), so layout changes need no Blender round trip.
"""
import os

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "public", "game"))
TMP = os.path.join(os.environ.get("TEMP", "/tmp"), "np_assets")
MED = os.path.join(TMP, "x_medieval-village-megakit_12563480", "Medieval Village MegaKit[Standard]", "glTF")
NAT = os.path.join(TMP, "x_stylized-nature-megakit_11055123", "glTF")

PIECES = [
    "Wall_Plaster_Straight", "Wall_Plaster_Window_Wide_Round", "Wall_Plaster_Window_Thin_Round", "Wall_Plaster_Door_Round",
    "Wall_Plaster_WoodGrid", "Wall_UnevenBrick_Straight", "Wall_UnevenBrick_Window_Wide_Round", "Wall_UnevenBrick_Window_Thin_Round",
    "Wall_UnevenBrick_Door_Round", "Wall_Arch", "Corner_Exterior_Wood", "Corner_Exterior_Brick", "Floor_WoodDark", "Floor_UnevenBrick",
    "Roof_RoundTiles_4x4", "Roof_RoundTiles_4x6", "Roof_RoundTiles_4x8", "Roof_RoundTiles_6x6", "Roof_RoundTiles_6x8", "Roof_RoundTiles_6x10",
    "Roof_RoundTiles_8x8", "Roof_RoundTiles_8x10", "Roof_Front_Brick4", "Roof_Front_Brick6", "Roof_Front_Brick8", "Roof_Tower_RoundTiles",
    "Prop_Chimney", "Prop_Chimney2", "Door_1_Round", "Door_2_Round", "Window_Wide_Round1", "Window_Thin_Round1",
    "WindowShutters_Wide_Round_Open", "WindowShutters_Thin_Round_Open", "Prop_Wagon", "Prop_Crate", "Prop_WoodenFence_Single",
    "Prop_WoodenFence_Extension1", "Prop_MetalFence_Ornament", "Balcony_Simple_Straight", "Stairs_Exterior_Straight", "Overhang_Plaster_Long",
    "Prop_ExteriorBorder_Straight1", "Prop_Support", "Window_Roof_Wide",
]
NATURE = ["Pine_1", "Pine_2", "Pine_3", "Pine_4", "Pine_5", "Rock_Medium_1", "Rock_Medium_2", "Rock_Medium_3", "DeadTree_1", "DeadTree_3", "Bush_Common"]

bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
missing = []
for folder, names in ((MED, PIECES), (NAT, NATURE)):
    for n in names:
        p = os.path.join(folder, n + ".gltf")
        if not os.path.exists(p):
            missing.append(n)
            continue
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=p)
        new = [o for o in bpy.data.objects if o not in before]
        for o in new:
            o.name = "m_" + o.name  # keep the clean name for the piece root
        root = bpy.data.objects.new(n, None)
        SC.collection.objects.link(root)
        for o in new:
            if o.parent is None:
                mw = o.matrix_world.copy()
                o.parent = root
                o.matrix_world = mw
print("missing", missing)
# merge duplicate materials (each import brings its own copies: MI_Plaster.001 ...)
base = {}
for m in list(bpy.data.materials):
    k = m.name.split(".")[0]
    if k in base and m is not base[k]:
        m.user_remap(base[k])
    else:
        base.setdefault(k, m)
for img in bpy.data.images:
    if img.size[0] > 1024:
        img.scale(1024, 1024)
for o in SC.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "kit.glb"), export_format="GLB", use_selection=True, export_image_format="AUTO",
                          export_materials="EXPORT", export_draco_mesh_compression_enable=False)
print("KIT", round(os.path.getsize(os.path.join(OUT, "kit.glb")) / 1e6, 2), "MB", flush=True)
