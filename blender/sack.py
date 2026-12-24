"""Blender 5.2. Build a gathered velvet bag and render the market still in Cycles.
Run blender -b -P blender/sack.py then node scripts/pack-sack.mjs
Use the three 2K JPG maps from Poly Haven's velour_velvet and poly_wool_herringbone.
"""
import bpy, math, os, random
from math import sin,cos,tau,pi
from mathutils import Vector
path=os.path.join(os.path.dirname(os.path.abspath(__file__)),'market')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
rng=random.Random(16)
def material(name,color,metal=0,rough=.4,fabric=None):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    nt=m.node_tree
    p=nt.nodes.get("Principled BSDF")
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    if fabric:
        def texture(k):
            tex=nt.nodes.new("ShaderNodeTexImage")
            tex.image=bpy.data.images.load(os.path.join(path,fabric+'_'+k+'.jpg'))
            if k!='Diffuse': tex.image.colorspace_settings.name='Non-Color'
            return tex.outputs[0]
        nt.links.new(texture('Diffuse'),p.inputs['Base Color'])
        norm=nt.nodes.new("ShaderNodeNormalMap")
        norm.inputs['Strength'].default_value=.68
        nt.links.new(texture("nor_gl"),norm.inputs['Color'])
        nt.links.new(norm.outputs[0],p.inputs['Normal'])
        split=nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(texture('arm'),split.inputs[0])
        nt.links.new(split.outputs[1],p.inputs['Roughness'])
        p.inputs['Sheen Weight'].default_value=.22
    return m
velvet=material("Cranberry velour",(.6,.03,.04),fabric='velour_velvet')
tweed=material("Woven lining",(.5,.5,.47),fabric='poly_wool_herringbone')
brass=material("Gilt",(.95,.54,.13),.79,.24)
cord=material("Thread",(.64,.37,.108),.28,.36)
pine=material("Fir",(.007,.088,.059),.21)
wine=material("Garnet",(.3,.012,.018),.21)
blue=material("Midnight",(.02,.056,.096),.26)
ivory=material("Cream",(.94,.79,.49))
def apply(o,m):
    o.data.materials.append(m)
    return o
def cube(p,d,m,a=0,r=.012):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p,rotation=(0,0,a))
    o=apply(bpy.context.object,m); o.dimensions=d
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    b=o.modifiers.new("Rolled edge","BEVEL");b.width=r;b.segments=3
    return o
def thread(pts,w,m):
    c=bpy.data.curves.new('Cord','CURVE');c.dimensions='3D';c.bevel_depth=w;c.bevel_resolution=1
    s=c.splines.new('POLY');s.points.add(len(pts)-1)
    for p,v in zip(s.points,pts):p.co=(*v,1)
    o=bpy.data.objects.new('Braid',c);scene.collection.objects.link(o);apply(o,m)
def sack():
    profile=[(.03,.015),(.42,.012),(.55,.06),(.63,.18),(.685,.36),(.677,.55),(.59,.77),(.46,.94),(.414,1.01),(.45,1.10),(.57,1.208),(.595,1.26),(.58,1.284),(.53,1.25),(.48,1.19),(.386,1.06),(.35,.91),(.025,.86)]
    pts=[];faces=[];n=128
    for j,(r,z) in enumerate(profile):
        for i in range(n):
            a=tau*i/n
            crease=.57*cos(14*a+z*1.5)+.24*sin(23*a-3*z)+.19*sin(8*a+1)
            d=r+(.012+max(0,z-.52)*.088)*crease+.014*cos(a*3+z*6)
            pts.append((d*cos(a)+.028*z,d*sin(a)*.92,z+max(0,z-1.04)*(.12*sin(5*a)+.12*cos(3*a))+.008*sin(3*a)*min(z*3,1)))
            if j:
                h=(j-1)*n+i;g=(j-1)*n+(i+1)%n;faces.append((h,g,g+n,h+n))
    me=bpy.data.meshes.new('Gathered velvet');me.from_pydata(pts,[],faces)
    o=bpy.data.objects.new('Sack',me);scene.collection.objects.link(o);apply(o,velvet);apply(o,tweed)
    uv=me.uv_layers.new()
    for f in me.polygons:
        j,i=divmod(f.index,n); f.use_smooth=True;f.material_index=int(j>=10)
        for k,(x,y) in zip(f.loop_indices,[(i,j),(i+1,j),(i+1,j+1),(i,j+1)]):
            uv.data[k].uv=(x/n*3,y/13)
    mod=o.modifiers.new("Soft folds","SUBSURF");mod.levels=1;mod.render_levels=2
sack()
for phase in (0,pi):
    def braid(t):
        r=.454+.012*cos(40*t+phase)
        return (.026+r*cos(t),.925*r*sin(t),1.033+.013*sin(40*t+phase))
    thread([braid(tau*i/500) for i in range(501)],.018,cord)
for sign in (-1,1):
    thread([(.037+sign*.235*sin(pi*i/60),-.44-.051*sin(i*pi/60),1.03+.085*sin(tau*i/60)+.09*sin(pi*i/60))for i in range(61)],.015,brass)
    thread([(.04+sign*(.16*t+.025*sin(t*7)),-.45-.208*sin(t*1.45),1.03-.54*t) for t in [i/45 for i in range(46)]],.015,cord)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,radius=.043,location=(.04+sign*.176,-.658,.49))
    apply(bpy.context.object,brass)
for j,(x,y,z,d,m,a) in enumerate([(-.16,.16,1.485,.37,pine,.19),(.19,.16,1.41,.34,blue,-.11),(-.28,-.12,1.29,.255,wine,-.42),(.22,-.13,1.31,.268,pine,.35),(-.01,-.26,1.23,.205,ivory,.09),(.012,.06,1.69,.21,wine,-.27)]):
    h=d*(1.16 if j==0 else .88)
    cube((x,y,z),(d,d,h),m,a)
    cube((x,y,z+h*.41),(d+.018,d+.018,h*.18),m,a)
    for sx,sy in ((.16,1),(1,.16)):
        cube((x,y,z),(d*sx+.022,d*sy+.022,h+.011),brass,a,.004)
    for sign in (-1,1):
        thread([(x+sign*.35*d*sin(pi*i/32),y+.026*sin(tau*i/32),z+h*.5+.2*d*sin(pi*i/32)+.025*sin(tau*i/32))for i in range(33)],.011,brass)
cube((.065,-.624,.688),(.315,.031,.162),brass)
cube((.065,-.646,.688),(.293,.021,.14),pine)
bpy.ops.object.text_add(location=(.065,-.659,.69),rotation=(pi/2,0,0))
o=apply(bpy.context.object,ivory);o.data.body="SACK";o.data.size=.095;o.data.space_character=1.12;o.data.extrude=.002;o.data.align_x='CENTER';o.data.align_y='CENTER'
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.convert(target='MESH')
bpy.ops.object.join()
o=bpy.context.object
scene.cursor.location=(0,0,0);bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
bpy.ops.export_scene.gltf(filepath=os.path.join(path,'sack.glb'),export_format='GLB',export_animations=False,export_image_format='AUTO')
def light(p,color,power,size):
    bpy.ops.object.light_add(type="AREA",location=p)
    l=bpy.context.object;l.data.color=color;l.data.energy=power;l.data.shape='DISK';l.data.size=size
    l.rotation_euler=(Vector((0,0,1))-l.location).to_track_quat('-Z','Y').to_euler()
light((-2,-2.4,3.4),(1,.81,.58),320,2.1)
light((1.8,-1.4,1.9),(.64,.78,1),125,1.55)
light((-.45,1.4,2.25),(1,.64,.3),390,1.35)
bpy.ops.object.camera_add(location=(1.24,-5,2.13))
cam=bpy.context.object;cam.rotation_euler=(Vector((0,0,.91))-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.lens=81
scene.camera=cam
scene.render.engine='CYCLES';scene.cycles.samples=48;scene.cycles.use_denoising=True
scene.render.film_transparent=True;scene.render.resolution_x=1024;scene.render.resolution_y=1024
scene.render.filepath=os.path.join(path,'sack.png')
bpy.ops.render.render(write_still=True)

