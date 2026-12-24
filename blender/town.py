"""HO HO HOLD: the town around the square (exec'd by build.py, shares its helpers and globals).

Christmas market (one stall per token in the sack), ice rink, carousel, string lights across the square, wreaths, snowmen,
benches and sleds, and the cast: jointed porcelain figurines (Santa, elves, townsfolk, children, Krampus, reindeer) whose
limbs are separate objects pivoting at hip, shoulder and neck so three.js can walk them.
"""

mat("M_ice", (0.55, 0.66, 0.78), 0.08)
mat("M_canvas", (0.62, 0.10, 0.10), 0.7)          # market awnings: cranberry
mat("M_cream", (0.85, 0.80, 0.70), 0.7)           # awning stripes, carousel canopy
mat("M_bulb", (0.0, 0.0, 0.0), 1.0, 0, (1.0, 0.78, 0.45), 18.0)
mat("M_holly", (0.55, 0.03, 0.04), 0.4)
mat("M_carrot", (0.85, 0.35, 0.08), 0.6)
mat("P_coat", (0.10, 0.16, 0.30), 0.6)            # recoloured per walker in three.js
mat("P_scarf", (0.55, 0.05, 0.06), 0.8)
mat("P_trouser", (0.06, 0.06, 0.07), 0.7)
mat("P_cheek", (0.85, 0.45, 0.40), 0.5)
mat("P_white", (0.92, 0.92, 0.90), 0.5)
mat("P_deer", (0.33, 0.21, 0.12), 0.7)
mat("P_antler", (0.62, 0.52, 0.38), 0.6)
mat("P_stripe", (0.80, 0.10, 0.10), 0.5)
mat("P_brass", (0.80, 0.60, 0.30), 0.3, 1.0)

LAYOUT["stalls"] = []
LAYOUT["strings"] = []
LAYOUT["benches"] = []


# ----------------------------------------------------------------------------------------------------------- market
def stall(x, y, yaw, i):
    M = F(x, y, 0, yaw)
    w, d, h = 1.9, 1.3, 2.1
    # posts, back wall, counter
    for sx in (-w / 2, w / 2):
        for sy in (-d / 2, d / 2):
            box("M_timber", (sx, sy, h / 2), (0.1, 0.1, h), M)
    box("M_wood", (0, d / 2, h * 0.5), (w, 0.06, h), M)
    box("M_wood", (0, -d / 2 + 0.05, 0.5), (w, 0.5, 1.0), M)
    box("M_timber", (0, -d / 2 - 0.05, 1.03), (w + 0.12, 0.62, 0.06), M)
    box("M_snow", (0, -d / 2 - 0.05, 1.07), (w + 0.1, 0.5, 0.02), M)
    # pitched roof with an awning valance in cranberry and cream
    gable_roof(M @ Matrix.Rotation(math.pi / 2, 4, "Z"), d, w, h, 0.7, over=0.25)
    for k in range(6):
        xx = -w / 2 - 0.12 + (k + 0.5) * (w + 0.24) / 6
        box("M_canvas" if k % 2 == 0 else "M_cream", (xx, -d / 2 - 0.3, h - 0.12), ((w + 0.24) / 6, 0.04, 0.32), M)
    # a string of bulbs along the eave
    for k in range(9):
        xx = -w / 2 + k * w / 8
        sphere("M_bulb", (xx, -d / 2 - 0.34, h - 0.32 - 0.05 * math.sin(k / 8 * math.pi)), 0.035, M, group="village", seg=8)
    # wares on the counter: little gift boxes and jars
    for k in range(4):
        box("M_canvas" if k % 2 else "M_cream", (-0.6 + k * 0.4, -d / 2 - 0.02, 1.16), (0.18, 0.18, 0.16), M)
    # the sign board (the token's logo and live price are drawn on it in three.js)
    box("M_timber", (0, -d / 2 - 0.28, h + 0.62), (1.1, 0.06, 0.62), M)
    LAYOUT["stalls"].append({"p": to3(M @ Vector((0, -d / 2 - 0.32, h + 0.62))), "yaw": round(yaw, 4), "lamp": to3(M @ Vector((0.75, -d / 2 - 0.5, 1.5))), "i": i})
    LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 1.3})


def market():
    """13 stalls on an arc across the front of the square, between the paths."""
    spokes = (240, 282, 325)
    angles = []
    a = 208.0
    while len(angles) < 13:
        if all(abs(a - s) > 6.5 for s in spokes):
            angles.append(a)
        a += 9.6
    for i, deg in enumerate(angles):
        x, y = at(deg, 11.6)
        stall(x, y, facing(x, y), i)


# ----------------------------------------------------------------------------------------------------------- ice rink
def ice_rink():
    cx, cy = at(178, 12.6)
    yaw = facing(cx, cy) + math.pi / 2
    M = F(cx, cy, 0, yaw)
    rx, ry = 3.4, 2.1
    bm = bmesh.new()
    seg = 48
    c = bm.verts.new((0, 0, 0.08))
    ring = [bm.verts.new((rx * math.cos(2 * math.pi * k / seg), ry * math.sin(2 * math.pi * k / seg), 0.08)) for k in range(seg)]
    for k in range(seg):
        bm.faces.new((c, ring[k], ring[(k + 1) % seg]))
    finish("ice", bm, "M_ice", "village", M)
    # low timber boards round the ice, with a snow lip, and four lamp posts
    for k in range(seg):
        a0, a1 = 2 * math.pi * k / seg, 2 * math.pi * (k + 1) / seg
        p0 = Vector(((rx + 0.1) * math.cos(a0), (ry + 0.1) * math.sin(a0), 0))
        p1 = Vector(((rx + 0.1) * math.cos(a1), (ry + 0.1) * math.sin(a1), 0))
        mid = (p0 + p1) / 2
        L = (p1 - p0).length
        ang = math.atan2(p1.y - p0.y, p1.x - p0.x)
        box("M_wood", (0, 0, 0.3), (L + 0.02, 0.1, 0.6), M @ F(mid.x, mid.y, 0, ang))
        box("M_snow", (0, 0, 0.63), (L + 0.02, 0.14, 0.06), M @ F(mid.x, mid.y, 0, ang))
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        p = M @ Vector(((rx + 0.6) * math.cos(a), (ry + 0.6) * math.sin(a), 0))
        street_lamp(p.x, p.y)
    anchor("rink", M @ Vector((0, 0, 0.1)), yaw)
    LAYOUT["rink"] = {"c": to3(M @ Vector((0, 0, 0.1))), "rx": rx - 0.5, "ry": ry - 0.4, "yaw": round(yaw, 4)}
    LAYOUT["obstacles"].append({"c": to3((cx, cy, 0)), "r": 3.8})


# ----------------------------------------------------------------------------------------------------------- carousel (base baked, the turning top is a prop)
def carousel():
    cx, cy = at(113, 11.0)
    M = F(cx, cy)
    cyl("M_stone", (0, 0, 0), 2.5, 0.25, M, seg=48)
    cyl("M_brass", (0, 0, 0.25), 2.55, 0.05, M, seg=48)
    anchor("carousel", M @ Vector((0, 0, 0.3)))
    LAYOUT["obstacles"].append({"c": to3((cx, cy, 0)), "r": 2.8})


def carousel_prop():
    def top():
        cyl("M_wood", (0, 0, 0), 2.3, 0.12, None, group="prop", seg=48)
        cyl("P_brass", (0, 0, 0.12), 0.16, 3.0, None, group="prop", seg=16)
        # striped canopy
        seg = 16
        for k in range(seg):
            a0, a1 = 2 * math.pi * k / seg, 2 * math.pi * (k + 1) / seg
            bm = bmesh.new()
            v = [bm.verts.new((2.5 * math.cos(a0), 2.5 * math.sin(a0), 2.9)), bm.verts.new((2.5 * math.cos(a1), 2.5 * math.sin(a1), 2.9)), bm.verts.new((0, 0, 3.9))]
            bm.faces.new(v)
            finish("canopy", bm, "M_canvas" if k % 2 == 0 else "M_cream", "prop")
        cyl("P_brass", (0, 0, 2.75), 2.52, 0.16, None, group="prop", seg=48)
        sphere("P_brass", (0, 0, 4.0), 0.16, None, seg=12)
        for k in range(24):
            a = 2 * math.pi * k / 24
            sphere("M_bulb", (2.52 * math.cos(a), 2.52 * math.sin(a), 2.72), 0.05, None, seg=8)
        # eight brass poles; the reindeer riders are added in three.js so they can bob
        for k in range(8):
            a = 2 * math.pi * k / 8
            cyl("P_brass", (1.65 * math.cos(a), 1.65 * math.sin(a), 0.12), 0.035, 2.65, None, group="prop", seg=8)
    prop_join("prop_carousel", collect(top))


# ----------------------------------------------------------------------------------------------------------- string lights across the square, wreaths, snowmen, benches
def catenary(p0, p1, sag=0.6, n=18, name="string"):
    pts = []
    for k in range(n + 1):
        t = k / n
        p = p0.lerp(p1, t)
        p.z -= sag * 4 * t * (1 - t)
        pts.append(p)
    for k in range(n):
        a, b = pts[k], pts[k + 1]
        mid = (a + b) / 2
        L = (b - a).length
        dirv = (b - a).normalized()
        rot = dirv.to_track_quat("X", "Z").to_matrix().to_4x4()
        box("M_iron", (0, 0, 0), (L, 0.015, 0.015), Matrix.Translation(mid) @ rot)
        if k % 2 == 0:
            sphere("M_bulb", (a.x, a.y, a.z - 0.06), 0.045, None, group="village", seg=8)
    LAYOUT["strings"].append([to3(p) for p in pts[::3]])


def string_lights():
    lamps = [at(a + 20, 9.2) for a in range(0, 360, 40)]
    for i in range(len(lamps)):
        a = Vector((*lamps[i], 3.55))
        b = Vector((*lamps[(i + 1) % len(lamps)], 3.55))
        catenary(a, b, sag=0.55)
    # and from the tree's collar up to the lamps, like a maypole of lights
    for i in range(0, len(lamps), 2):
        catenary(Vector((0, 0, 11.5)), Vector((*lamps[i], 3.6)), sag=1.2, n=24)


def wreath(M, x, y, z, r=0.32):
    """A wreath on a wall facing local -y: needles ring, red bow, three berries."""
    torus("M_needles", (x, y, z), r, r * 0.32, M, group="village", seg=24, rot=Matrix.Rotation(math.pi / 2, 4, "X"))
    box("M_holly", (x, y - 0.06, z - r), (0.22, 0.06, 0.12), M)
    for dx in (-0.06, 0.0, 0.06):
        sphere("M_holly", (x + dx, y - 0.08, z + r * 0.8), 0.035, M, group="village", seg=8)


def snowman(x, y, yaw=0.0, s=1.0):
    M = F(x, y, 0, yaw)
    for z, r in ((0.45, 0.5), (1.15, 0.36), (1.65, 0.25)):
        sphere("M_snow", (0, 0, z * s), r * s, M, group="village", seg=18)
    cyl("M_iron", (0, 0, 1.86 * s), 0.2 * s, 0.05 * s, M, seg=16)
    cyl("M_iron", (0, 0, 1.9 * s), 0.14 * s, 0.32 * s, M, seg=16)
    cyl("M_holly", (0, 0, 1.94 * s), 0.145 * s, 0.05 * s, M, seg=16)
    cyl("M_carrot", (0, -0.24 * s, 1.66 * s), 0.035 * s, 0.22 * s, M @ Matrix.Translation((0, -0.24 * s, 1.66 * s)) @ Matrix.Rotation(-math.pi / 2, 4, "X") @ Matrix.Translation((0, 0.24 * s, -1.66 * s)), seg=8, r2=0.002)
    for z in (1.05, 1.2, 1.35):
        sphere("M_iron", (0, -0.35 * s, z * s), 0.035 * s, M, group="village", seg=8)
    for dx in (-0.08, 0.08):
        sphere("M_iron", (dx * s, -0.22 * s, 1.72 * s), 0.03 * s, M, group="village", seg=8)
    torus("M_canvas", (0, 0, 1.42 * s), 0.27 * s, 0.06 * s, M, group="village", seg=20)
    box("M_canvas", (0.12 * s, -0.26 * s, 1.2 * s), (0.1 * s, 0.05 * s, 0.4 * s), M)
    for sgn in (-1, 1):
        box("M_bark", (sgn * 0.55 * s, 0, 1.3 * s), (0.6 * s, 0.03 * s, 0.03 * s), M @ Matrix.Translation((sgn * 0.55 * s, 0, 1.3 * s)) @ Matrix.Rotation(sgn * 0.5, 4, "Y") @ Matrix.Translation((-sgn * 0.55 * s, 0, -1.3 * s)))
    LAYOUT["obstacles"].append({"c": to3((x, y, 0)), "r": 0.7 * s})


def bench(x, y, yaw):
    M = F(x, y, 0, yaw)
    box("M_wood", (0, 0, 0.45), (1.6, 0.45, 0.06), M)
    box("M_wood", (0, 0.2, 0.75), (1.6, 0.05, 0.4), M)
    box("M_snow", (0, 0, 0.5), (1.5, 0.4, 0.04), M)
    for sx in (-0.7, 0.7):
        box("M_iron", (sx, 0, 0.22), (0.06, 0.45, 0.45), M)
    LAYOUT["benches"].append({"p": to3(M @ Vector((0, -0.05, 0.5))), "yaw": round(yaw, 4)})


def town_decor():
    market()
    ice_rink()
    carousel()
    string_lights()
    for (deg, r, s) in ((60, 9.8, 1.0), (196, 9.6, 0.85), (350, 10.0, 1.1), (140, 21.0, 0.9)):
        x, y = at(deg, r)
        snowman(x, y, facing(x, y) + math.pi, s)
    for deg in (30, 70, 150, 300):
        x, y = at(deg, 8.9)
        bench(x, y, facing(x, y) + math.pi)
    # reindeer stable fence by the sleigh port (the team waits here between flights)
    sx, sy = at(150, 20.5)
    anchor("stable", (sx, sy, 0), facing(sx, sy))


# ----------------------------------------------------------------------------------------------------------- the cast (unbaked, jointed)
def part(parent, name, pivot, fn):
    """Build geometry with fn() in character space, then make it one object with its origin at `pivot`, parented."""
    objs = collect(fn)
    ob = prop_join(name, objs)
    PROPS.remove(ob)
    ob.data.transform(Matrix.Translation(-Vector(pivot)))
    ob.location = pivot
    ob.parent = parent
    return ob


def figure(name, build):
    root = bpy.data.objects.new(name, None)
    SC.collection.objects.link(root)
    PROPS.append(root)
    build(root)
    return root


def capsule(m, a, b, r, seg=14, r2=None):
    """A limb from point a to point b (tapered), smooth."""
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    rot = (b - a).normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    T = Matrix.Translation(a) @ rot
    cyl(m, (0, 0, 0), r, L, T, group="prop", seg=seg, r2=r if r2 is None else r2)
    sphere(m, tuple(a), r, None, seg=seg)
    sphere(m, tuple(b), r if r2 is None else r2, None, seg=seg)


def legs(root, trouser, boot, hip=0.48, spread=0.09, thick=0.075):
    for s, nm in ((-1, "legL"), (1, "legR")):
        def fn(s=s):
            capsule(trouser, (s * spread, 0, hip), (s * spread, 0, 0.12), thick, r2=thick * 0.85)
            sphere(boot, (s * spread, -0.04, 0.07), thick * 1.25, None, scale=(1.0, 1.5, 0.75), seg=14)
        part(root, root.name + "_" + nm, (s * spread, 0, hip), fn)


def arms(root, sleeve, hand, shoulder=1.05, wide=0.26, length=0.42, thick=0.065, cuff=None):
    for s, nm in ((-1, "armL"), (1, "armR")):
        def fn(s=s):
            capsule(sleeve, (s * wide, 0, shoulder), (s * (wide + 0.04), 0, shoulder - length), thick, r2=thick * 0.9)
            if cuff:
                torus(cuff, (s * (wide + 0.04), 0, shoulder - length + 0.02), thick * 0.95, thick * 0.35, None, seg=16)
            sphere(hand, (s * (wide + 0.045), 0, shoulder - length - 0.06), thick * 1.05, None, seg=12)
        part(root, root.name + "_" + nm, (s * wide, 0, shoulder), fn)


def char_santa():
    def build(root):
        legs(root, "P_red", "P_black", hip=0.5, spread=0.1, thick=0.085)
        def torso():
            cyl("P_red", (0, 0, 0.42), 0.31, 0.7, None, group="prop", seg=28, r2=0.24)
            sphere("P_red", (0, -0.03, 0.78), 0.3, None, scale=(1.0, 0.95, 1.05), seg=24)       # the belly
            torus("P_fur", (0, 0, 0.44), 0.31, 0.06, None, seg=28)                               # hem trim
            box("P_fur", (0, -0.29, 0.78), (0.1, 0.04, 0.62), None, group="prop")               # front trim
            cyl("P_black", (0, 0, 0.72), 0.315, 0.1, None, group="prop", seg=28)                # belt
            box("P_brass", (0, -0.31, 0.77), (0.14, 0.03, 0.12), None, group="prop")
            torus("P_fur", (0, 0, 1.1), 0.2, 0.06, None, seg=24)                                 # collar
        part(root, root.name + "_torso", (0, 0, 0.5), torso)
        arms(root, "P_red", "P_black", shoulder=1.04, wide=0.3, length=0.42, thick=0.075, cuff="P_fur")
        def head():
            sphere("P_skin", (0, 0, 1.3), 0.15, None, seg=22)
            sphere("P_skin", (0, -0.145, 1.3), 0.035, None, seg=10)                              # nose
            for s in (-1, 1):
                sphere("P_cheek", (s * 0.075, -0.12, 1.27), 0.03, None, seg=10)
                sphere("P_black", (s * 0.05, -0.135, 1.34), 0.015, None, seg=8)
                torus("P_brass", (s * 0.05, -0.15, 1.34), 0.03, 0.006, None, seg=14, rot=Matrix.Rotation(math.pi / 2, 4, "X"))
                sphere("P_fur", (s * 0.045, -0.15, 1.265), 0.04, None, scale=(1.3, 0.7, 0.55), seg=10)   # moustache
                sphere("P_fur", (s * 0.055, -0.13, 1.385), 0.025, None, scale=(1.4, 0.6, 0.5), seg=8)    # brows
            sphere("P_fur", (0, -0.06, 1.17), 0.15, None, scale=(1.0, 0.8, 1.15), seg=18)       # beard
            cyl("P_fur", (0, -0.07, 1.0), 0.07, 0.12, None, group="prop", seg=12, r2=0.12)
            torus("P_fur", (0, 0, 1.42), 0.15, 0.045, None, seg=22)
            cyl("P_red", (0, 0.0, 1.42), 0.145, 0.22, None, group="prop", seg=18, r2=0.07)
            capsule("P_red", (0, 0.0, 1.62), (0.05, 0.14, 1.6), 0.07, r2=0.03)
            sphere("P_fur", (0.06, 0.2, 1.58), 0.05, None, seg=10)
        part(root, root.name + "_head", (0, 0, 1.15), head)
    figure("char_santa", build)


def char_elf():
    def build(root):
        legs(root, "P_stripe", "P_green", hip=0.38, spread=0.07, thick=0.055)
        def torso():
            cyl("P_green", (0, 0, 0.3), 0.2, 0.42, None, group="prop", seg=24, r2=0.15)
            for k in range(8):                                                                  # a scalloped hem
                a = 2 * math.pi * k / 8
                sphere("P_green", (0.19 * math.cos(a), 0.19 * math.sin(a), 0.3), 0.05, None, seg=8)
            cyl("P_brass", (0, 0, 0.42), 0.18, 0.05, None, group="prop", seg=24)
            torus("P_fur", (0, 0, 0.72), 0.12, 0.03, None, seg=18)
        part(root, root.name + "_torso", (0, 0, 0.38), torso)
        arms(root, "P_green", "P_skin", shoulder=0.68, wide=0.18, length=0.3, thick=0.045)
        def head():
            sphere("P_skin", (0, 0, 0.86), 0.12, None, seg=20)
            sphere("P_cheek", (0, -0.115, 0.85), 0.025, None, seg=8)
            for s in (-1, 1):
                sphere("P_black", (s * 0.045, -0.105, 0.89), 0.013, None, seg=8)
                cyl("P_skin", (s * 0.12, 0, 0.86), 0.03, 0.1, Matrix.Translation((s * 0.12, 0, 0.86)) @ Matrix.Rotation(s * 1.1, 4, "Y") @ Matrix.Translation((-s * 0.12, 0, -0.86)), group="prop", seg=8, r2=0.002)
            cyl("P_green", (0, 0, 0.93), 0.125, 0.3, None, group="prop", seg=16, r2=0.01)
            torus("P_fur", (0, 0, 0.94), 0.12, 0.028, None, seg=16)
            sphere("P_brass", (0, 0, 1.24), 0.028, None, seg=8)
        part(root, root.name + "_head", (0, 0, 0.74), head)
    figure("char_elf", build)


def char_folk(name, child=False, tophat=False):
    k = 0.72 if child else 1.0
    def build(root):
        legs(root, "P_trouser", "P_black", hip=0.48 * k, spread=0.08 * k, thick=0.07 * k)
        def torso():
            cyl("P_coat", (0, 0, 0.36 * k), 0.24 * k, 0.75 * k, None, group="prop", seg=24, r2=0.19 * k)  # a long winter coat
            for z in (0.62, 0.78, 0.94):
                sphere("P_brass", (0, -0.21 * k, z * k), 0.018 * k, None, seg=8)
            torus("P_scarf", (0, 0, 1.08 * k), 0.13 * k, 0.05 * k, None, seg=18)
            box("P_scarf", (0.07 * k, -0.15 * k, 0.92 * k), (0.07 * k, 0.03 * k, 0.28 * k), None, group="prop")
        part(root, root.name + "_torso", (0, 0, 0.48 * k), torso)
        arms(root, "P_coat", "P_black", shoulder=1.02 * k, wide=0.23 * k, length=0.4 * k, thick=0.06 * k)
        def head():
            sphere("P_skin", (0, 0, 1.26 * k), 0.12 * k, None, seg=20)
            sphere("P_cheek", (0, -0.115 * k, 1.25 * k), 0.022 * k, None, seg=8)
            for s in (-1, 1):
                sphere("P_black", (s * 0.042 * k, -0.105 * k, 1.29 * k), 0.012 * k, None, seg=8)
            if tophat:
                cyl("P_black", (0, 0, 1.33 * k), 0.17 * k, 0.02 * k, None, group="prop", seg=20)
                cyl("P_black", (0, 0, 1.35 * k), 0.1 * k, 0.2 * k, None, group="prop", seg=20)
                cyl("P_scarf", (0, 0, 1.36 * k), 0.102 * k, 0.04 * k, None, group="prop", seg=20)
            else:
                sphere("P_scarf", (0, 0, 1.3 * k), 0.125 * k, None, scale=(1, 1, 0.85), seg=18)
                torus("P_white", (0, 0, 1.3 * k), 0.12 * k, 0.03 * k, None, seg=16)
                sphere("P_white", (0, 0, 1.44 * k), 0.04 * k, None, seg=10)
        part(root, root.name + "_head", (0, 0, 1.12 * k), head)
    figure(name, build)


def char_krampus():
    def build(root):
        legs(root, "P_furdark", "P_black", hip=0.55, spread=0.12, thick=0.09)
        def torso():
            sphere("P_furdark", (0, 0, 0.88), 0.32, None, scale=(1.0, 0.85, 1.35), seg=22)
            for k in range(10):                                                                 # shaggy fur tufts
                a = 2 * math.pi * k / 10
                sphere("P_furdark", (0.3 * math.cos(a), 0.26 * math.sin(a), 0.62 + 0.06 * (k % 3)), 0.09, None, seg=8)
            torus("P_iron", (0, 0, 0.75), 0.32, 0.018, None, seg=24) if "P_iron" in MATS else torus("M_iron", (0, 0, 0.75), 0.32, 0.018, None, seg=24)
            # the sack of coal on his back
            sphere("P_coal", (0, 0.34, 0.95), 0.24, None, scale=(1, 0.8, 1.2), seg=14)
        part(root, root.name + "_torso", (0, 0, 0.55), torso)
        arms(root, "P_furdark", "P_black", shoulder=1.2, wide=0.32, length=0.55, thick=0.075)
        def head():
            sphere("P_furdark", (0, -0.03, 1.48), 0.19, None, scale=(0.9, 1.0, 1.05), seg=18)
            sphere("P_black", (0, -0.17, 1.42), 0.07, None, scale=(1, 1.2, 0.8), seg=12)
            capsule("P_red", (0, -0.2, 1.36), (0.02, -0.26, 1.18), 0.028, r2=0.012)            # the tongue
            for s in (-1, 1):
                sphere("M_cave", (s * 0.07, -0.16, 1.53), 0.022, None, seg=8)                   # eyes, a cold green
                pts = [(s * (0.1 + 0.14 * t), 0.02 + 0.12 * t, 1.62 + 0.3 * t - 0.18 * t * t) for t in (0, 0.33, 0.66, 1.0)]
                for (p0, p1), rr in zip(zip(pts, pts[1:]), (0.05, 0.038, 0.026)):
                    capsule("P_horn", p0, p1, rr, seg=10, r2=rr * 0.75)
        part(root, root.name + "_head", (0, 0, 1.3), head)
    figure("char_krampus", build)


def char_deer():
    """A reindeer: body + head as one, four legs pivoting at the hips; a red harness with brass bells."""
    def build(root):
        def body():
            sphere("P_deer", (0, 0, 1.0), 0.32, None, scale=(0.75, 1.55, 0.8), seg=20)
            sphere("P_white", (0, 0.46, 1.05), 0.12, None, seg=10)                              # tail patch
            capsule("P_deer", (0, -0.4, 1.15), (0, -0.62, 1.48), 0.13, r2=0.1)                  # neck
            sphere("P_deer", (0, -0.72, 1.55), 0.13, None, scale=(0.85, 1.35, 0.9), seg=16)     # head
            sphere("P_black", (0, -0.9, 1.52), 0.045, None, seg=10)                             # nose
            for s in (-1, 1):
                sphere("P_black", (s * 0.07, -0.76, 1.6), 0.018, None, seg=8)
                capsule("P_deer", (s * 0.08, -0.62, 1.66), (s * 0.18, -0.58, 1.72), 0.03, r2=0.015)   # ears
                pts = [(s * 0.05, -0.66, 1.66), (s * 0.12, -0.6, 1.9), (s * 0.26, -0.55, 2.05), (s * 0.3, -0.62, 2.2)]
                for p0, p1 in zip(pts, pts[1:]):
                    capsule("P_antler", p0, p1, 0.022, seg=8, r2=0.016)
                capsule("P_antler", (s * 0.12, -0.6, 1.9), (s * 0.14, -0.78, 2.02), 0.016, seg=8, r2=0.01)
            torus("P_red", (0, -0.42, 1.12), 0.2, 0.035, None, seg=20, rot=Matrix.Rotation(0.6, 4, "X"))   # harness collar
            for k in range(5):
                a = -0.6 + k * 0.3
                sphere("P_brass", (math.sin(a) * 0.21, -0.48 - math.cos(a) * 0.04, 1.0 + 0.03 * k), 0.03, None, seg=8)
            box("P_red", (0, 0, 1.28), (0.5, 0.12, 0.04), None, group="prop")
        part(root, root.name + "_body", (0, 0, 0.9), body)
        for nm, (x, y) in (("legFL", (-0.15, -0.35)), ("legFR", (0.15, -0.35)), ("legBL", (-0.15, 0.35)), ("legBR", (0.15, 0.35))):
            def fn(x=x, y=y):
                capsule("P_deer", (x, y, 0.85), (x, y, 0.08), 0.05, r2=0.035)
                sphere("P_black", (x, y - 0.02, 0.05), 0.045, None, scale=(1, 1.3, 0.8), seg=8)
            part(root, root.name + "_" + nm, (x, y, 0.85), fn)
    figure("char_deer", build)


def cast():
    char_santa()
    char_elf()
    char_folk("char_man", tophat=True)
    char_folk("char_woman")
    char_folk("char_child", child=True)
    char_krampus()
    char_deer()
    carousel_prop()


# ----------------------------------------------------------------------------------------------------------- townhouses round the rim
TOWN_ANGLES = (28, 70, 107, 142, 181, 222, 262, 300, 343)


def townhouses():
    random.seed(33)
    walls = ("M_plaster", "M_brick", "M_stone", "M_plaster", "M_brick")
    for i, deg in enumerate(TOWN_ANGLES):
        r = 20.6 + random.uniform(-0.4, 0.6)
        x, y = at(deg, r)
        two = i % 3 != 1
        house(x, y, facing(x, y), random.uniform(4.0, 5.0), random.uniform(3.4, 4.0), 5.4 if two else 3.6, random.uniform(1.8, 2.4),
              "home%d" % i, wall=walls[i % len(walls)], windows=3 if two else 2, floors=2 if two else 1)
