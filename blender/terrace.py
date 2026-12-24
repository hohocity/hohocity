"""Cycles facade atlas. Run with blender -b -t 6 -P blender/terrace.py
from the project root. Three homes above three shop windows, 3 m per bay."""
import bpy, math, random, os
from math import sin, cos, pi
random.seed(41)
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.samples=14
s.cycles.use_denoising=True
s.cycles.max_bounces=3
s.render.resolution_x=2304
s.render.resolution_y=1536
s.render.resolution_percentage=100
s.render.image_settings.file_format='WEBP'
s.render.image_settings.quality=94
s.render.filepath=os.path.abspath("public/game/town/bays.webp")
s.world=bpy.data.worlds.new('overcast')
s.world.color=(.58,.62,.72)
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
s.view_settings.exposure=.25
bpy.ops.object.camera_add(location=(0,-16,3),rotation=(pi/2,0,0))
s.camera=bpy.context.object
s.camera.data.type='ORTHO'
s.camera.data.ortho_scale=9
bpy.ops.object.light_add(type='SUN',rotation=(.83,-.54,-.25))
bpy.context.object.data.energy=2.55
bpy.context.object.data.angle=.24

def mat(name,rgb,tex=None,power=0,scale=.6,metal=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    n=m.node_tree.nodes;l=m.node_tree.links.new;p=n.get("Principled BSDF")
    p.inputs["Base Color"].default_value=(*rgb,1)
    p.inputs["Metallic"].default_value=metal
    if power:
        p.inputs['Emission Color'].default_value=(*rgb,1)
        p.inputs['Emission Strength'].default_value=power
    if tex:
        t=n.new("ShaderNodeTexImage");t.image=bpy.data.images.load(os.path.abspath("public/ph/tex/"+tex+".webp"),check_existing=True)
        t.projection='BOX'
        coord=n.new("ShaderNodeTexCoord");vec=n.new("ShaderNodeVectorMath");vec.operation='SCALE';vec.inputs["Scale"].default_value=scale
        l(coord.outputs["Object"],vec.inputs[0]);l(vec.outputs[0],t.inputs["Vector"])
        mix=n.new("ShaderNodeMixRGB");mix.blend_type='MULTIPLY';mix.inputs[0].default_value=1;mix.inputs[2].default_value=(*rgb,1)
        l(t.outputs[0],mix.inputs[1]);l(mix.outputs[0],p.inputs['Base Color'])
        b=n.new('ShaderNodeBump');b.inputs['Strength'].default_value=.42;b.inputs['Distance'].default_value=.032
        l(t.outputs[0],b.inputs['Height']);l(b.outputs[0],p.inputs['Normal'])
    return m

stone=mat('Bath stone',(1.65,1.65,1.8),'old_sandstone_02',scale=.84)
brick=mat('Clinker',(.85,.61,.47),'brick_diff')
cream=mat("Portland",(.61,.548,.43))
pale=mat('Limewash',(1.35,2.2,2.4),'brick_diff')
pine=mat("Pine",(.018,.064,.053))
ink=mat("Cast iron",(.009,.014,.019),metal=.47)
gold=mat("Aged brass",(.66,.35,.105),metal=.76)
oak=mat("Oak",(.142,.05,.019))
red=mat('Garnet',(.15,.019,.015))
velvet=mat('Curtains',(.205,.07,.024))
silk=mat('Linen',(.78,.53,.27))
lit=mat("Bulb",(1,.46,.125),power=14)
books=[red,pine,cream,oak,velvet]
X=0;Z=0
# Linked primitives. Map masonry in world metres to keep bond across the reveals.
bpy.ops.object.empty_add(location=(0,0,0))
origin=bpy.context.object
for m in [stone,brick,pale]:
    for n in m.node_tree.nodes:
        if n.type=='TEX_COORD': n.object=origin
def box(m,x,z,y,w,h,d=.08,bevel=.009,angle=0):
    mesh=bpy.data.meshes.new('trim')
    mesh.from_pydata([(i*w/2,j*d/2,k*h/2) for i in (-1,1) for j in (-1,1) for k in (-1,1)],[],[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)])
    ob=bpy.data.objects.new(m.name,mesh);s.collection.objects.link(ob)
    ob.location=(X+x,-y,Z+z);ob.rotation_euler.y=angle
    mesh.materials.append(m)
    if bevel:
        b=ob.modifiers.new("eased arris",'BEVEL');b.width=bevel;b.segments=2
    return ob
def light(x,z,y,power):
    bpy.ops.object.light_add(type='POINT',location=(X+x,-y,Z+z))
    a=bpy.context.object.data;a.energy=power;a.color=(1,.5,.155);a.shadow_soft_size=.31

for j in range(6):
    X=(j%3-1)*3;Z=3 if j<3 else 0
    shop=j>=3
    wall=[brick,stone,pale,pine,red,oak][j]
    paint=wall if shop else [cream,oak,pine][j]
    w=1.12 if shop else [.68,.63,.74][j]
    base=.4 if shop else .48;top=2.57 if shop else 2.39
    # Deep reveals and a full interior behind every sash.
    box(wall,0,base*.5,.0,3,base,.34)
    box(wall,0,(top+3)/2,.0,3,3-top,.34)
    for side in [-1,1]:
        box(wall,side*(w+1.5)/2,(base+top)/2,0,1.5-w,top-base,.34)
        box(paint,side*w,(base+top)/2,.18,.095,top-base+.04,.14)
        box(oak,side*1.47,1.5,-.91,.06,3,1.5)
    box(cream,0,1.5,-1.68,3,3,.09)
    for h in [.05,2.93]:box(oak,0,h,-.9,3,.1,1.68)
    light(-.19,1.91,-.77,83 if shop else 139)
    if j==3 or j==1:
        # The inn and the upstairs rooms share linen shades and panelling.
        for side in [-1,1]:
            for i in range(9):
                box(pine if shop else silk,side*(w-i*.039),1.42,-.28+.052*cos(i*2),.056,2.26,.09,.021,side*i*.008)
        for pos in ([-.54,.54] if shop else [0]):
            box(gold,pos,2.32,-.69,.024,1.41,.025)
            bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=.232,radius2=.146,depth=.219,location=(X+pos,.69,Z+1.68))
            bpy.context.object.data.materials.append(lit)
        box(oak,0,.62,-.7,2.35,.12,.72)
        for pos in [-.7,.67]:
            box(oak,pos,.61,-.56,.059,.924,.047)
            box(oak,pos+.24,.61,-.56,.059,.924,.047)
            box(oak,pos+.12,1.04,-.56,.295,.104,.047)
        box(silk,0,1.99,-.25,2.15,.31,.057)
    elif shop:
        for h in [.67,1.14,1.65,2.16]:
            box(oak,0,h,-.51,2.37,.07,.39)
            x=-w+.03
            while x<w-.09:
                a=random.uniform(.043,.125) if j==4 else random.uniform(.19,.37)
                b=random.uniform(.19,.41)
                box(random.choice(books),x+a/2,h+b/2+.03,-.48,a,b,.21,.004)
                box(gold,x+a/2,h+.1,-.365,a*.89,.024,.01,.002)
                if j==5:box(gold,x+a/2,h+b/2+.03,-.36,.03,b,.015)
                x+=a+.012
    else:
        for side in [-1,1]:
            for i in range(9):
                box(velvet if j==0 else silk,side*(w-i*.047),1.42,-.28+.065*cos(i*2),.064,2.22,.09,.028,side*i*.015)
        box(gold,.12,2.36,-.55,.022,1,.022)
        bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=.231,radius2=.13,depth=.218,location=(X+.12,.55,Z+1.81))
        bpy.context.object.data.materials.append(lit)
    for i in range(-1,2):
        box(ink,i*w*.5,1.45,.15,.039,top-base,.067)
    for h in [base,1.34,2.01,top]:
        box(paint,0,h,.184,w*2,.052 if h==2.01 else .081,.07)
    for side in [-1,1]:
        box(cream if not shop else paint,side*(w+.119),1.42,.21,.122,top-base+.16,.18)
        if shop:
            for t in [-1,1]:box(gold,side*1.35+t*.046,1.48,.217,.012,2.31,.041)
    for h,width,depth in [(base-.053,.23,.32),(base-.137,.13,.21),(top+.07,.21,.24),(top+.16,.32,.38)]:
        box(cream if not shop else paint,0,h,.205,w*2+width*2,.095,depth)
    if not shop:
        for k in [-1,1]:box(cream,k*.56,base-.225,.23,.137,.19,.24,.023)
        if j==1:
            for k in [-1,1]:box(cream,k*.47,2.707,.25,1.03,.105,.37,.01,.253*k)
        if j==0:
            for i in range(-4,5):
                a=i*.172
                box(stone,1.19*sin(a),1.51+1.19*cos(a),.235,.197,.212,.18,.008,a)
            box(cream,0,2.68,.27,.17,.33,.21)
    else:
        box(gold,0,.21,.19,2.62,.027)
        box(gold,0,2.697,.38,2.88,.024)
bpy.ops.render.render(write_still=True)

