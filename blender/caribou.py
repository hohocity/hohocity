"""HO HO HOLD • winter caribou. Refit the supplied CC0 Quaternius rig in rest space.
blender -b Horse.blend -P blender/caribou.py
"""
import bpy, bmesh, math, random, os
from mathutils import Vector,Matrix
from math import sin,cos,pi,exp
random.seed(44)
arm=next(o for o in bpy.data.objects if o.type=='ARMATURE')
body=next(o for o in bpy.data.objects if o.type=='MESH')
arm.data.pose_position="REST"
bpy.context.view_layer.update()
for o in bpy.context.selected_objects:o.select_set(False)
body.select_set(True);bpy.context.view_layer.objects.active=body
# Compact tail, thicker neck, longer guard hairs, taper the pasterns.
for v in body.data.vertices:
    x,y,z=v.co
    tail=sum(g.weight for g in v.groups if body.vertex_groups[g.group].name.startswith('Tail'))
    if tail:
        v.co.z+=(4.79-z)*.78*tail
        v.co.y+=(2.86-y)*.44*tail
        v.co.x*=1-.32*tail
    if z>2.7 and y<-2.55:
        v.co.x*=1.14
        if y>-3.7:v.co.y-=.25*exp(-((z-4.45)**2))
    if z<2.4 and z>.55:v.co.x=.65*(1 if x>0 else -1)*.11+x*.89
    if z>5.35 and y>-3.6:v.co.z-=.26*(z-5.35)
mod=body.modifiers.new("Anatomy","SUBSURF");mod.levels=2
bpy.ops.object.modifier_move_to_index(modifier=mod.name,index=0)
bpy.ops.object.modifier_apply(modifier=mod.name)
def material(name,c,rough=.72,metal=0):
    m=bpy.data.materials.new(name);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough
    return m
fur=material('Rangifer',(1,1,1),.96)
body.data.materials.clear();body.data.materials.append(fur)
for p in body.data.polygons:p.material_index=0;p.use_smooth=True
col=body.data.color_attributes.new(name="Pelage",type='FLOAT_COLOR',domain='POINT')
body.data.color_attributes.active_color=col
def sat(x):return min(1,max(0,x))
for v in body.data.vertices:
    x,y,z=v.co
    c=Vector((.152,.078,.042))
    c*=.64+.71*sat(abs(x))+.23*sin(2.35*y+z)
    c=c.lerp(Vector((.053,.026,.014)),sat((2.95-z)*1.4))
    c=c.lerp(Vector((.68,.595,.47)),max(sat((z-3)*.8)*sat((-y-1.86)*1.27)*sat((y+4)*1.6),sat((y-2.61)*2)*sat(z-3.46),sat((3.33-z)*2.1)*sat(1.5-abs(y))))
    c=c.lerp(Vector((.43,.35,.275)),sat((.72-z)*8))
    c=c.lerp(Vector((.021,.015,.012)),sat((.51-z)*17))
    c=c.lerp(Vector((.056,.027,.017)),sat((-y-4)*2))
    c*=random.uniform(.85,1.13)
    col.data[v.index].color=(*c,1)
# Secondary detail is bound directly to the same skeleton, so there are
# no separate root transforms for antlers, muzzle, bridle or martingale.
bone=material('Weathered horn',(.295,.207,.137))
cream=material('Winter guard hair',(.55,.454,.337),.96)
umber=material('Ear',(.117,.054,.025))
dark=material('Nose',(.016,.011,.01),.31)
eye=material('Eye',(.004,.002,.001),.12)
leather=material('Russet harness',(.095,.014,.009),.43)
gold=material('Bell metal',(.765,.409,.1),.3,.73)
meshes={}
def part(parent,m):
    if parent not in meshes: meshes[parent]=bmesh.new()
    if m.name not in body.data.materials:body.data.materials.append(m)
    return meshes[parent],body.data.materials.find(m.name)
def oval(m,p,r,parent="Head",rotation=0,n=12):
    bm,idx=part(parent,m)
    mat=Matrix.Translation(p)@Matrix.Rotation(rotation,4,'Y')@Matrix.Diagonal((*r,1))
    verts=bmesh.ops.create_uvsphere(bm,u_segments=n,v_segments=8,radius=1,matrix=mat)['verts']
    for v in verts:
        for f in v.link_faces:f.material_index=idx;f.smooth=True
def hose(m,pts,rad,parent="Head",segments=8):
    bm,idx=part(parent,m);rings=[];axis=Vector((1,.1,.02))
    pts=list(map(Vector,pts))
    for i,p in enumerate(pts):
        d=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
        side=d.cross(axis).normalized();axis=side.cross(d).normalized()
        rings.append([bm.verts.new(p+rad[i]*(axis*cos(2*pi*j/segments)+side*sin(2*pi*j/segments))) for j in range(segments)])
    for a,b in zip(rings,rings[1:]):
        for j in range(segments):
            f=bm.faces.new([a[j-1],a[j],b[j],b[j-1]]);f.material_index=idx;f.smooth=True
for sign in [-1,1]:
    def S(x,y,z):return (x*sign,y,z)
    # Broad curved beams and forked palms. Brow tines turn forwards.
    pts=[S(.225,-3.93,6.21),S(.31,-3.84,6.72),S(.55,-3.46,7.06),S(.86,-3,7.46),S(1.06,-2.76,7.92),S(1.12,-2.8,8.42),S(.98,-3,8.88),S(.74,-3.22,9.17)]
    hose(bone,pts,[.142,.125,.105,.094,.098,.088,.06,.006],segments=12)
    for i in [2,3,4,5,6]:
        p=Vector(pts[i]);u=random.uniform(.7,1.05)
        hose(bone,[p,p+Vector(S(.14,-.21,.11)),p+Vector(S(.255,-.39,.4*u)),p+Vector(S(.2,-.49,.78*u))],[.079,.059,.04,.004])
    hose(bone,[pts[1],S(.42,-4.28,6.91),S(.49,-4.65,7.13),S(.46,-4.84,7.56)],[.091,.071,.055,.005])
    hose(bone,[S(.48,-4.61,7.09),S(.38,-4.87,7.16),S(.33,-5,7.36)],[.054,.034,.004])
    for j in range(4): oval(bone,S(.29,-3.87,6.56+j*.039),(.143,.144,.028))
    oval(umber,S(.624,-3.57,6.46),(.235,.148,.48),rotation=sign*1.06)
    oval(cream,S(.64,-3.68,6.47),(.149,.059,.34),rotation=sign*1.06)
    oval(umber,S(.43,-4.16,6.008),(.143,.225,.165))
    oval(eye,S(.515,-4.22,6.02),(.077,.096,.081))
    oval(cream,S(.586,-4.272,6.06),(.018,.021,.019),n=7)
    oval(eye,S(.17,-5.13,5.36),(.082,.066,.041),rotation=sign*.36)
    hose(leather,[S(.28,-4.81,5.47),S(.378,-4.48,5.58),S(.53,-4.06,5.68),S(.57,-3.64,5.97),S(.45,-3.39,6.34),S(.12,-3.46,6.59)],[.036]*6)
    oval(gold,S(.54,-4.06,5.68),(.045,.085,.084))
    for j in range(95):
        z=random.uniform(3.28,5.79);x=random.uniform(.05,.69);y=-2.93-.37*(z-4)+.33*x*x
        hose(cream,[S(x,y,z),S(x,y-.06,z-.21),S(x*.93,y+.01,z-random.uniform(.245,.359))],[.021,.015,.001],"Shoulders",5)
oval(dark,(0,-5.019,5.31),(.284,.185,.19))
oval(cream,(0,-4.77,5.085),(.244,.25,.083))
for i in range(2):
    p=[(.306*cos(a),-4.766+.166*sin(a),5.406+.286*sin(a)) for a in [pi*j/12 for j in range(25)]]
    hose(leather if not i else gold,p,[.043 if not i else .013]*25)
for y,z,rx,ry,rz,parent in [(-2.31,4.43,1.115,.53,1.25,"Shoulders"),(-.02,3.84,.822,.02,1.142,"Body")]:
    for d in [-.106,.106,0]:
        p=[(rx*cos(a),y+ry*sin(a)+d,z+rz*sin(a)) for a in [pi*j/24 for j in range(49)]]
        hose(gold if d else leather,p,[.018 if d else .115]*len(p),parent)
    for k in range(1,16):
        a=pi*k/8
        oval(gold,((rx+.103)*cos(a),y+ry*sin(a),z+(rz+.103)*sin(a)),(.075,.072,.075),parent,n=8)
parts=[]
for key,bm in meshes.items():
    me=bpy.data.meshes.new(key);bm.to_mesh(me);bm.free()
    for m in body.data.materials:me.materials.append(m)
    ob=bpy.data.objects.new(key,me);bpy.context.collection.objects.link(ob)
    ob.vertex_groups.new(name=key).add(list(range(len(me.vertices))),1,"REPLACE")
    c=me.color_attributes.new(name="Pelage",type="FLOAT_COLOR",domain="POINT")
    for v in c.data:v.color=(1,1,1,1)
    ob.select_set(True);parts.append(ob)
bpy.ops.object.join()
arm.data.pose_position="POSE";arm.scale*=.226
arm.select_set(True)
bpy.context.view_layer.update()
out=os.path.abspath(os.path.join(os.path.dirname(__file__),"../public/game/chars/reindeer.glb"))
bpy.ops.export_scene.gltf(filepath=out,export_format="GLB",use_selection=True,export_animations=True,export_animation_mode="ACTIONS",export_skins=True,export_vertex_color="ACTIVE",export_all_vertex_colors=False)
print("Winter caribou",out)
