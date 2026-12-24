import bpy, os, sys, math
from mathutils import Vector
ARGS = sys.argv[sys.argv.index("--") + 1:]
out = ARGS[0]; names = ARGS[1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "game", "chars")
pose = None
if os.path.exists(os.path.join(D, "..", "anims.glb")):
    pass
for i, n in enumerate(names):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(D, n + ".glb"))
    for o in bpy.data.objects:
        if o not in before and o.parent is None:
            o.location.x += (i - (len(names) - 1) / 2) * 1.1
w = bpy.data.worlds.new("w"); SC.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.5, 0.55, 0.62, 1); w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
sun = bpy.data.lights.new("s", "SUN"); sun.energy = 3.5; so = bpy.data.objects.new("s", sun); so.rotation_euler = (math.radians(50), 0, math.radians(30)); SC.collection.objects.link(so)
cam = bpy.data.cameras.new("c"); cam.lens = 35; co = bpy.data.objects.new("c", cam); SC.collection.objects.link(co); SC.camera = co
W = max(2.4, len(names) * 1.1 + 0.6)
co.location = (0, -W * 1.9, 0.95); co.rotation_euler = (math.radians(89), 0, 0)
SC.render.engine = "BLENDER_EEVEE"; SC.render.resolution_x = 1400; SC.render.resolution_y = 700; SC.view_settings.view_transform = "AgX"
SC.render.filepath = out; SC.render.image_settings.file_format = "JPEG"
bpy.ops.render.render(write_still=True)
