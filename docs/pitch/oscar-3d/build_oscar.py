"""Build and animate the Oscar mascot in Blender.

An original stylized character: chibi proportions, lavender shirt, striped
maroon tie, short dark curly hair, holding the rubber stamp from the app's
OscarMark logo. 5 s loop: waves, stamps a paper, gives a knowing brow raise.

Run:
  blender -b -P build_oscar.py -- [--still FRAME] [--render] [--out DIR]
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.dirname(os.path.abspath(__file__))
STILL = None
RENDER = "--render" in argv
if "--still" in argv:
    STILL = [int(f) for f in argv[argv.index("--still") + 1].split(",")]
if "--out" in argv:
    OUT = argv[argv.index("--out") + 1]

FPS, END = 24, 120
WAVE_BEND, WAVE_TWIST = 72, -90
OUTLINES = False
R = math.radians

# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start, scene.frame_end = 1, END


# ---------------------------------------------------------------- materials
def mat(name, color, rough=0.5, sss=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.4, 0.15, 0.08)
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = 1.0
    return m


SKIN = mat("Skin", (0.3, 0.14, 0.07), 0.42, sss=0.3)
HAIR = mat("Hair", (0.025, 0.02, 0.018), 0.7)
SHIRT = mat("Shirt", (0.5, 0.32, 0.78), 0.6)
COLLAR = mat("Collar", (0.58, 0.42, 0.84), 0.6)
PANTS = mat("Pants", (0.08, 0.085, 0.1), 0.6)
SHOE = mat("Shoe", (0.04, 0.025, 0.02), 0.3)
WHITE = mat("EyeWhite", (0.92, 0.9, 0.87), 0.06)
IRIS = mat("Iris", (0.16, 0.08, 0.035), 0.05)
# radial iris: warm amber ring fading to a dark limbal edge
_t = IRIS.node_tree
_tc = _t.nodes.new("ShaderNodeTexCoord")
_sep = _t.nodes.new("ShaderNodeSeparateXYZ")
_cmb = _t.nodes.new("ShaderNodeCombineXYZ")
_len = _t.nodes.new("ShaderNodeVectorMath")
_len.operation = "LENGTH"
_rmp = _t.nodes.new("ShaderNodeValToRGB")
_e = _rmp.color_ramp.elements
_e[0].position, _e[0].color = 0.3, (0.42, 0.22, 0.07, 1)
_e[1].position, _e[1].color = 0.95, (0.04, 0.02, 0.01, 1)
_mid = _rmp.color_ramp.elements.new(0.7)
_mid.color = (0.2, 0.09, 0.03, 1)
_t.links.new(_tc.outputs["Object"], _sep.inputs[0])
_t.links.new(_sep.outputs["X"], _cmb.inputs["X"])
_t.links.new(_sep.outputs["Z"], _cmb.inputs["Z"])
_t.links.new(_cmb.outputs[0], _len.inputs[0])
_t.links.new(_len.outputs["Value"], _rmp.inputs["Fac"])
_t.links.new(_rmp.outputs["Color"], _t.nodes["Principled BSDF"].inputs["Base Color"])
CHEEK = mat("Cheek", (0.55, 0.2, 0.15), 0.6)
TEETH = mat("Teeth", (0.95, 0.93, 0.9), 0.3)
TONGUE = mat("Tongue", (0.65, 0.2, 0.22), 0.5)


def add_bump(m, scale, strength, kind="noise"):
    t = m.node_tree
    if kind == "noise":
        tex = t.nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = scale
        tex.inputs["Detail"].default_value = 6
    else:
        tex = t.nodes.new("ShaderNodeTexWave")
        tex.inputs["Scale"].default_value = scale
    bump = t.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    t.links.new(tex.outputs["Fac"], bump.inputs["Height"])
    t.links.new(bump.outputs["Normal"], t.nodes["Principled BSDF"].inputs["Normal"])


add_bump(HAIR, 28, 0.9)
HAIR.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.012, 0.009, 0.008, 1)
HAIR.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.55
SHIRT.node_tree.nodes["Principled BSDF"].inputs["Sheen Weight"].default_value = 0.4
add_bump(SHIRT, 220, 0.08, "wave")
add_bump(SKIN, 120, 0.03)
PUPIL = mat("Pupil", (0.03, 0.02, 0.015), 0.1)
SHINE = mat("Shine", (1, 1, 1), 0.1, emit=(1, 1, 1))
MOUTH = mat("Mouth", (0.15, 0.04, 0.04), 0.5)
INK = mat("StampInk", (0.09, 0.09, 0.09), 0.35)
RUBBER = mat("Rubber", (0.6, 0.05, 0.06), 0.6)
WOOD = mat("Wood", (0.36, 0.2, 0.1), 0.5)
PAPER = mat("Paper", (0.95, 0.94, 0.9), 0.8)
REDINK = mat("RedInk", (0.7, 0.04, 0.05), 0.7)
GROUND = mat("Ground", (0.78, 0.74, 0.86), 0.9)

# tie: maroon with diagonal pink stripes
TIE = bpy.data.materials.new("Tie")
TIE.use_nodes = True
nt = TIE.node_tree
bsdf = nt.nodes["Principled BSDF"]
bsdf.inputs["Roughness"].default_value = 0.4
tc = nt.nodes.new("ShaderNodeTexCoord")
wave = nt.nodes.new("ShaderNodeTexWave")
wave.wave_type, wave.bands_direction = "BANDS", "DIAGONAL"
wave.inputs["Scale"].default_value = 7
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.interpolation = "CONSTANT"
ramp.color_ramp.elements[0].color = (0.28, 0.03, 0.07, 1)
ramp.color_ramp.elements[1].position = 0.72
ramp.color_ramp.elements[1].color = (0.75, 0.45, 0.55, 1)
nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])
nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

OUTLINE = bpy.data.materials.new("Outline")
OUTLINE.use_nodes = True
OUTLINE.use_backface_culling = True
on = OUTLINE.node_tree.nodes
on.remove(on["Principled BSDF"])
em = on.new("ShaderNodeEmission")
em.inputs["Color"].default_value = (0.02, 0.015, 0.02, 1)
OUTLINE.node_tree.links.new(em.outputs[0], on["Material Output"].inputs[0])


# ---------------------------------------------------------------- helpers
def finish(o, material, parent=None, smooth=True, outline=0.0):
    o.data.materials.append(material)
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    if parent:
        o.parent = parent
    if outline and OUTLINES:
        o.data.materials.append(OUTLINE)
        s = o.modifiers.new("Outline", "SOLIDIFY")
        s.thickness = outline
        s.offset = 1
        s.use_flip_normals = True
        s.material_offset = len(o.data.materials) - 1
    return o


def sphere(name, loc, scale, material, parent=None, r=1.0, outline=0.0, seg=48):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r)
    o = bpy.context.object
    o.name = name
    o.location, o.scale = loc, scale
    return finish(o, material, parent, outline=outline)


def cyl(name, loc, r, depth, material, parent=None, rot=(0, 0, 0), outline=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=r, depth=depth)
    o = bpy.context.object
    o.name = name
    o.location, o.rotation_euler = loc, rot
    bev = o.modifiers.new("Bevel", "BEVEL")
    bev.width, bev.segments = min(r, depth) * 0.3, 3
    return finish(o, material, parent, outline=outline)


def box(name, loc, size, material, parent=None, bevel=0.03, outline=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.name = name
    o.location, o.scale = loc, size
    bpy.ops.object.transform_apply(scale=True)
    b = o.modifiers.new("Bevel", "BEVEL")
    b.width, b.segments = bevel, 4
    return finish(o, material, parent, outline=outline)


def capsule(name, length, r, material, parent, outline=0.0):
    """Capsule hanging down from its parent's origin along -Z."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=20, radius=r)
    o = bpy.context.object
    o.name = name
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for v in bm.verts:
        if v.co.z < 0:
            v.co.z -= length
    bm.to_mesh(o.data)
    bm.free()
    return finish(o, material, parent, outline=outline)


def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None)
    scene.collection.objects.link(o)
    o.location = loc
    o.parent = parent
    o.empty_display_size = 0.15
    return o


def key(o, path, frame, value, index=-1):
    setattr(o, path, value) if index < 0 else getattr(o, path).__setitem__(index, value)
    o.keyframe_insert(path, frame=frame, index=index)


# ---------------------------------------------------------------- rig
root = empty("Oscar", (0, 0, 0))
hip = empty("Hip", (0, 0, 0.8), root)

# legs + shoes (on root, they stay planted)
for sx in (-1, 1):
    capsule(f"Leg.{'L' if sx > 0 else 'R'}", 0.55, 0.15, PANTS,
            empty(f"LegTop.{sx}", (0.22 * sx, 0, 0.78), root), outline=0.012)
    sphere(f"Shoe.{sx}", (0.23 * sx, -0.06, 0.08), (0.17, 0.25, 0.1), SHOE, root, outline=0.012)

# torso
body = sphere("Body", (0, 0, 0.45), (0.62, 0.47, 0.72), SHIRT, hip, outline=0.015)
sphere("Belt", (0, 0, 0.0), (0.5, 0.39, 0.07), PANTS, hip)
pocket = box("Pocket", (0.3, -0.39, 0.62), (0.17, 0.02, 0.19), COLLAR, hip, bevel=0.012)
pocket.rotation_euler = (R(-14), 0, R(-26))
cyl("Pen", (0.27, -0.39, 0.74), 0.016, 0.14, INK, hip, rot=(R(-14), 0, R(-26)))

# collar wings
for sx in (-1, 1):
    bpy.ops.mesh.primitive_cone_add(vertices=3, radius1=0.13, depth=0.04)
    c = bpy.context.object
    c.name = f"Collar.{sx}"
    c.location = (0.09 * sx, -0.25, 1.03)
    c.rotation_euler = (R(-65), 0, R(90 + 25 * sx))
    finish(c, COLLAR, hip, smooth=False, outline=0.008)
sphere("NeckBand", (0, -0.02, 1.06), (0.28, 0.24, 0.07), COLLAR, hip)

# tie: shaped strip, shrink-wrapped onto the shirt
verts, faces, rows, cols = [], [], 14, 4
for i in range(rows + 1):
    t = i / rows
    z = 1.0 - 0.72 * t
    w = 0.045 + 0.09 * min(t / 0.85, 1)
    if t > 0.9:
        w *= (1 - t) / 0.1
    for j in range(cols + 1):
        verts.append(((j / cols - 0.5) * 2 * w, -0.6, z))
for i in range(rows):
    for j in range(cols):
        a = i * (cols + 1) + j
        faces.append((a, a + 1, a + cols + 2, a + cols + 1))
me = bpy.data.meshes.new("Tie")
me.from_pydata(verts, [], faces)
tie = bpy.data.objects.new("Tie", me)
scene.collection.objects.link(tie)
tie.parent = hip
sw = tie.modifiers.new("Wrap", "SHRINKWRAP")
sw.target, sw.offset, sw.wrap_method = body, 0.018, "PROJECT"
sw.use_project_y, sw.use_negative_direction, sw.use_positive_direction = True, True, True
so = tie.modifiers.new("Thick", "SOLIDIFY")
so.thickness = 0.02
finish(tie, TIE, outline=0.008)
sphere("TieKnot", (0, -0.29, 1.0), (0.065, 0.045, 0.06), TIE, hip, outline=0.008)

# ---- head
neck = empty("Neck", (0, 0, 1.05), hip)
headc = empty("HeadCenter", (0, 0, 0.5), neck)
head = sphere("Head", (0, 0, 0), (0.72, 0.7, 0.74), SKIN, headc, seg=96)


def bump(co, center, radius, push):
    d = (co - Vector(center)).length
    return push * math.exp(-(d / radius) ** 2)


bm = bmesh.new()
bm.from_mesh(head.data)
for v in bm.verts:
    c = v.co.copy()
    n = c.normalized()
    if c.z < 0.1 and c.y < 0.4:  # fuller cheeks and a broad jaw
        k = min(1, (0.1 - c.z) / 0.8) * (1 if c.y < 0 else 1 - c.y / 0.4)
        c.x *= 1 + 0.13 * k
    c += n * bump(c, (0, -0.8, -0.62), 0.33, 0.07)       # chin
    c += n * bump(c, (0, -0.86, 0.36), 0.42, 0.035)      # brow ridge
    for sx in (-1, 1):
        c += n * bump(c, (0.5 * sx, -0.75, -0.18), 0.3, 0.05)  # apple cheeks
    if c.z > 0.5:
        c.z -= (c.z - 0.5) * 0.08
    v.co = c
bm.to_mesh(head.data)
bm.free()
for sx in (-1, 1):
    sphere(f"Ear.{sx}", (0.7 * sx, 0.02, -0.02), (0.1, 0.07, 0.15), SKIN, headc, outline=0.01)
sphere("Nose", (0, -0.735, -0.11), (0.1, 0.085, 0.085), SKIN, headc)
sphere("NoseBridge", (0, -0.7, 0.0), (0.05, 0.05, 0.1), SKIN, headc)
for sx in (-1, 1):
    sphere(f"NoseWing.{sx}", (0.07 * sx, -0.705, -0.14), (0.05, 0.05, 0.045), SKIN, headc)

# hair: a cap with a hairline, covered in curls
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1)
cap = bpy.context.object
cap.name = "Hair"
bm = bmesh.new()
bm.from_mesh(cap.data)
kill = [v for v in bm.verts if v.co.z < -0.05 and v.co.y < 0.3
        or v.co.z < 0.38 and v.co.y < -0.35
        or v.co.z < -0.45]
bmesh.ops.delete(bm, geom=kill, context="VERTS")
bm.to_mesh(cap.data)
bm.free()
cap.scale = (0.75, 0.73, 0.77)
cap.location = (0, 0.01, 0.02)
finish(cap, HAIR, headc, outline=0.012)
mb = bpy.data.metaballs.new("CurlsMB")
mb.resolution = 0.03
mb.render_resolution = 0.018
mb.threshold = 0.6
n, golden = 420, math.pi * (3 - math.sqrt(5))
for i in range(n):
    z = 1 - 2 * (i + 0.5) / n
    rr = math.sqrt(1 - z * z)
    x, y = math.cos(golden * i) * rr, math.sin(golden * i) * rr
    if (z < -0.05 and y < 0.3) or (z < 0.42 and y < -0.32) or z < -0.42:
        continue
    el = mb.elements.new()
    el.co = (x * 0.75, y * 0.73 + 0.01, z * (0.76 + 0.1 * max(0.0, z)) + 0.03)
    el.radius = 0.13 + 0.04 * ((i * 7919) % 5) / 4
    el.stiffness = 1.1
mbo = bpy.data.objects.new("CurlsMB", mb)
scene.collection.objects.link(mbo)
mbo.parent = headc
bpy.context.view_layer.objects.active = mbo
mbo.select_set(True)
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
curl_mesh = bpy.data.meshes.new_from_object(mbo.evaluated_get(dg))
curl = bpy.data.objects.new("Curls", curl_mesh)
scene.collection.objects.link(curl)
bpy.data.objects.remove(mbo)
finish(curl, HAIR, headc)

# eyes (on a shared empty so a Z-scale blinks them)
eyes = empty("Eyes", (0, -0.6, 0.0), headc)
gaze, lids, eyeballs = {}, {}, {}
for sx in (-1, 1):
    eb = empty(f"EyeBall.{sx}", (0.25 * sx, 0, 0), eyes)
    eb.scale = (1.12, 1.12, 1.12)
    eyeballs[sx] = eb
    sphere(f"Eye.{sx}", (0, 0, 0), (0.14, 0.09, 0.165), WHITE, eb)
    g = empty(f"Gaze.{sx}", (0, 0, 0), eb)
    gaze[sx] = g
    sphere(f"Iris.{sx}", (0, -0.068, -0.01), (0.088, 0.035, 0.1), IRIS, g)
    sphere(f"Pupil.{sx}", (0, -0.092, -0.01), (0.048, 0.02, 0.055), PUPIL, g)
    sphere(f"Shine.{sx}", (0.03, -0.112, 0.035), (0.026, 0.01, 0.026), SHINE, g, seg=16)
    sphere(f"Shine2.{sx}", (-0.028, -0.108, -0.045), (0.012, 0.006, 0.012), SHINE, g, seg=16)
    # upper lid: a skin dome; its height sets how open the eye is
    lid = sphere(f"Lid.{sx}", (0, 0.004, 0.075), (0.152, 0.1, 0.13), SKIN, eb)
    bm = bmesh.new()
    bm.from_mesh(lid.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.02], context="VERTS")
    bm.to_mesh(lid.data)
    bm.free()
    lids[sx] = lid
    sphere(f"Cheek.{sx}", (0.36 * sx, -0.56, -0.2), (0.11, 0.05, 0.07), CHEEK, headc)

# eyebrows: thick, the right one (screen-left) cocked for the smirk
brows = {}
for sx in (-1, 1):
    pivot = empty(f"BrowPivot.{sx}", (0.24 * sx, -0.66, 0.2), headc)
    b = capsule(f"Brow.{sx}", 0.19, 0.05, HAIR, pivot)
    for v in b.data.vertices:  # taper toward the outer end, flatten onto the face
        t = max(0.0, min(1.0, -v.co.z / 0.24))
        k = 1.25 - 0.55 * (t if sx > 0 else 1 - t)
        v.co.x *= k * 0.7
        v.co.y *= k
    b.rotation_euler = (0, R(90), 0)
    b.location = (0.1 * sx, 0, 0)
    b.scale = (1, 1, 1)
    pivot.rotation_euler = (R(-10), R(-8 * sx), 0)
    brows[sx] = pivot

# smirk: lower half of a torus, tilted
bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.032,
                                 major_segments=48, minor_segments=12)
mouth = bpy.context.object
mouth.name = "Mouth"
bm = bmesh.new()
bm.from_mesh(mouth.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y > -0.04], context="VERTS")
bm.to_mesh(mouth.data)
bm.free()
mouth.location = (0.03, -0.66, -0.22)
mouth.rotation_euler = (R(90), R(-9), 0)
mouth.scale = (1, 0.7, 1)
finish(mouth, MOUTH, headc)

mouth_open = empty("MouthOpen", (0.02, -0.64, -0.27), headc)
sphere("MouthCavity", (0, 0, 0), (0.15, 0.06, 0.1), MOUTH, mouth_open)
box("Teeth", (0, -0.045, 0.06), (0.17, 0.02, 0.04), TEETH, mouth_open, bevel=0.012)
sphere("Tongue", (0, -0.04, -0.055), (0.09, 0.03, 0.04), TONGUE, mouth_open)
mouth_open.rotation_euler = (R(12), 0, R(-4))

bpy.ops.mesh.primitive_torus_add(major_radius=0.12, minor_radius=0.03,
                                 major_segments=48, minor_segments=12)
frown = bpy.context.object
frown.name = "MouthFrown"
bm = bmesh.new()
bm.from_mesh(frown.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y < 0.03], context="VERTS")
bm.to_mesh(frown.data)
bm.free()
frown.location = (0.02, -0.665, -0.33)
frown.rotation_euler = (R(90), R(4), 0)
frown.scale = (1, 0.6, 1)
finish(frown, MOUTH, headc)
for o in (frown, *mouth_open.children):
    o.hide_render = o.hide_viewport = o.parent is mouth_open or o is frown

# ---- arms: pivots at the shoulders, capsule + cuff + hand hang down -Z
#      with an elbow halfway, so a wave can bend the forearm up instead of
#      raising one straight arm (which reads as a salute).
ELBOW = 0.3
arms, elbows = {}, {}


def taper(o, z0):
    """Wide at the shoulder, narrower at the wrist; z0 is the object's offset below the shoulder."""
    for v in o.data.vertices:
        t = max(0.0, min(1.0, (z0 - v.co.z) / 0.6))
        v.co.x *= 1 - 0.18 * t
        v.co.y *= 1 - 0.18 * t


for sx in (-1, 1):
    sh = empty(f"Shoulder.{sx}", (0.55 * sx, 0, 0.78), hip)
    taper(capsule(f"Sleeve.{sx}", ELBOW, 0.14, SHIRT, sh), 0)
    el = empty(f"Elbow.{sx}", (0, 0, -ELBOW), sh)
    el.rotation_mode = "ZYX"  # twist the forearm first, then bend it
    taper(capsule(f"Forearm.{sx}", 0.5 - ELBOW, 0.14, SHIRT, el), ELBOW)
    e = -ELBOW
    cyl(f"Cuff.{sx}", (0, 0, -0.6 - e), 0.125, 0.08, COLLAR, el)
    palm = sphere(f"Hand.{sx}", (0, 0, -0.71 - e), (0.075, 0.11, 0.1), SKIN, el)
    for k, fy in enumerate((-0.065, 0.0, 0.065)):
        f = capsule(f"Finger.{sx}.{k}", 0.075 - 0.01 * abs(k - 1), 0.037, SKIN, el)
        f.location = (0, fy, -0.775 - e)
        f.rotation_euler = (R(-10), R(-8 * sx), 0)
    th = capsule(f"Thumb.{sx}", 0.06, 0.036, SKIN, el)
    th.location = (-0.02 * sx, -0.085, -0.68 - e)
    th.rotation_euler = (R(-55), R(-15 * sx), 0)
    arms[sx], elbows[sx] = sh, el

# ---- the stamp, held in the right hand (sx = -1), counter-rotated to stay upright
grip = empty("StampGrip", (0, -0.02, -0.74 + ELBOW), elbows[-1])  # the right elbow never bends
grip.rotation_mode = "ZYX"
sphere("StampKnob", (0, 0, 0.0), (0.085, 0.085, 0.07), INK, grip, outline=0.008)
cyl("StampHandle", (0, 0, -0.13), 0.045, 0.2, INK, grip, outline=0.008)
box("StampBase", (0, 0, -0.27), (0.28, 0.2, 0.08), INK, grip, outline=0.008)
box("StampPad", (0, 0, -0.325), (0.26, 0.18, 0.03), RUBBER, grip, bevel=0.01)
stamp_tip = empty("StampTip", (0, 0, -0.34), grip)

# ---------------------------------------------------------------- animation
def pose_arm(sx, frame, x, y, z=0.0):
    a = arms[sx]
    a.rotation_euler = (R(x), R(y), R(z))
    a.keyframe_insert("rotation_euler", frame=frame)
    if sx == -1:  # keep the stamp vertical
        grip.rotation_euler = (R(-x), R(-y), R(-z))
        grip.keyframe_insert("rotation_euler", frame=frame)


# breathing bob across the loop
for f in range(1, END + 1, 12):
    ph = (f - 1) / 24 * 2 * math.pi
    key(hip, "location", f, 0.8 + 0.018 * math.sin(ph), index=2)
    key(body, "scale", f, 0.72 + 0.01 * math.sin(ph), index=2)
key(hip, "location", END, 0.8, index=2)

# left arm (character's left, +X): wave hello with the elbow bent, then rest.
# The upper arm goes out to the side, the forearm points up with the palm to
# the camera, and the forearm rocks side to side.
L = 1
el = elbows[L]


def elbow(frame, bend, twist=0.0):
    el.rotation_euler = (0, R(bend), R(twist))
    el.keyframe_insert("rotation_euler", frame=frame)


pose_arm(L, 1, 0, -12)
elbow(1, 0)
pose_arm(L, 8, -10, -88)
elbow(8, -WAVE_BEND, WAVE_TWIST)
for i, f in enumerate(range(12, 40, 5)):
    elbow(f, -WAVE_BEND - (15 if i % 2 == 0 else -15), WAVE_TWIST)
pose_arm(L, 40, -10, -88)
elbow(40, -WAVE_BEND, WAVE_TWIST)
pose_arm(L, 46, -5, -35)  # lower with the elbow still bent, so the arm never sticks straight out
elbow(46, -WAVE_BEND, WAVE_TWIST)
pose_arm(L, 52, 0, -12)
elbow(52, 0)
pose_arm(L, END, 0, -12)
elbow(END, 0)

# right arm: lift the stamp, slam it at frame 70, lift off, rest
Rt = -1
SLAM = 70
pose_arm(Rt, 1, -28, 50)    # resting on the stamp
pose_arm(Rt, 44, -28, 50)
pose_arm(Rt, 58, -55, 75)   # wind up high
pose_arm(Rt, 66, -58, 80)
pose_arm(Rt, SLAM, -28, 50)  # down on the paper
pose_arm(Rt, 76, -30, 50)
pose_arm(Rt, 86, -45, 68)   # lift to admire
pose_arm(Rt, 100, -28, 50)
pose_arm(Rt, END, -28, 50)

# torso leans into the stamp
for f, lean in [(1, 0), (56, 0), (66, -4), (SLAM, 6), (80, 3), (104, 0), (END, 0)]:
    key(hip, "rotation_euler", f, R(lean), index=1)

# head: tilt with the wave, nod on the slam, cock toward the camera
for f, (rx, ry, rz) in [(1, (0, 0, 0)), (10, (0, 8, 6)), (40, (0, 8, -4)),
                        (56, (8, -4, -14)), (SLAM, (16, -4, -14)), (76, (10, -4, -14)),
                        (90, (-4, 10, 4)), (110, (-4, 10, 4)), (END, (0, 0, 0))]:
    neck.rotation_euler = (R(rx), R(ry), R(rz))
    neck.keyframe_insert("rotation_euler", frame=f)

# blinks
for f0 in (28, 99):
    for f, s in [(f0 - 2, 1), (f0, 0.08), (f0 + 2, 1)]:
        key(eyes, "scale", f, s, index=2)

# the knowing brow raise after the stamp
b = brows[-1]
for f, z in [(1, 0.2), (86, 0.2), (92, 0.27), (110, 0.27), (END, 0.2)]:
    key(b, "location", f, z, index=2)

# ---------------------------------------------------------------- set: desk + paper where the stamp lands
scene.frame_set(SLAM)
bpy.context.view_layer.update()
tip = stamp_tip.matrix_world.translation.copy()
desk_top = tip.z - 0.005
dx, dy = tip.x, tip.y
box("DeskTop", (dx, dy, desk_top - 0.04), (0.9, 0.7, 0.08), WOOD, outline=0.012)
for ox in (-0.38, 0.38):
    for oy in (-0.28, 0.28):
        box("DeskLeg", (dx + ox, dy + oy, (desk_top - 0.08) / 2), (0.07, 0.07, desk_top - 0.08), WOOD,
            bevel=0.01, outline=0.01)
paper = box("Paper", (dx, dy, desk_top + 0.003), (0.42, 0.32, 0.006), PAPER, bevel=0.002)
paper.rotation_euler = (0, 0, R(-8))
for i in range(4):
    box("Line", (dx - 0.06 + 0.0, dy + 0.1 - i * 0.05, desk_top + 0.008), (0.24, 0.012, 0.002),
        mat(f"Line{i}", (0.6, 0.6, 0.65)), bevel=0.0005)

# stamped mark: red ring + check, pops in on the slam
mark = empty("Mark", (dx, dy, desk_top + 0.009))
bpy.ops.mesh.primitive_torus_add(major_radius=0.09, minor_radius=0.008, major_segments=48, minor_segments=6)
finish(bpy.context.object, REDINK, mark).scale = (1, 1, 0.3)
for loc, size, rz in [((-0.025, -0.01, 0), (0.05, 0.016, 0.003), 45),
                      ((0.02, 0.01, 0), (0.1, 0.016, 0.003), -50)]:
    o = box("Check", loc, size, REDINK, mark, bevel=0.001)
    o.rotation_euler = (0, 0, R(rz))
for f, s in [(1, 0), (SLAM - 1, 0), (SLAM, 1.15), (SLAM + 3, 1), (114, 1), (118, 0), (END, 0)]:
    mark.scale = (s, s, 1)
    mark.keyframe_insert("scale", frame=f)

# ground
scene.render.film_transparent = True  # composite onto a backdrop afterwards

# ---------------------------------------------------------------- camera, lights, world
cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 75
cam = bpy.data.objects.new("Camera", cam_data)
scene.collection.objects.link(cam)
cam.location = (-1.2, -9.5, 2.4)
target = empty("CamTarget", (-0.4, 0, 1.35))
tr = cam.constraints.new("TRACK_TO")
tr.target = target
scene.camera = cam


def light(name, kind, loc, energy, color=(1, 1, 1), size=3):
    d = bpy.data.lights.new(name, kind)
    d.energy, d.color = energy, color
    if kind == "AREA":
        d.size = size
    o = bpy.data.objects.new(name, d)
    scene.collection.objects.link(o)
    o.location = loc
    c = o.constraints.new("TRACK_TO")
    c.target = target
    return o


light("Key", "AREA", (-4, -5, 6), 900, (1, 0.96, 0.9), 4)
light("Fill", "AREA", (5, -4, 3), 300, (0.85, 0.88, 1), 5)
light("Rim", "AREA", (2, 5, 5), 700, (0.9, 0.85, 1), 3)

world = bpy.data.worlds.new("World")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.9, 0.88, 0.95, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6

# ---------------------------------------------------------------- render settings
for engine in ():
    try:
        scene.render.engine = engine
        break
    except TypeError:
        pass
scene.eevee.taa_render_samples = 64
for attr in ("use_raytracing", "use_shadows"):
    if hasattr(scene.eevee, attr):
        setattr(scene.eevee, attr, True)
scene.render.resolution_x = scene.render.resolution_y = 1080
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.engine = "CYCLES"
try:
    cp = bpy.context.preferences.addons["cycles"].preferences
    cp.compute_device_type = "METAL"
    cp.get_devices()
    for d in cp.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:
    print("Cycles GPU unavailable:", e)
scene.cycles.samples = 160
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "AgX"
try:
    scene.view_settings.look = "AgX - Punchy"
except TypeError:
    pass
scene.view_settings.exposure = 0.0

scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "oscar.blend"))

if STILL:
    for f in STILL:
        scene.frame_set(f)
        scene.render.filepath = os.path.join(OUT, f"still_{f:03d}.png")
        bpy.ops.render.render(write_still=True)
if RENDER:
    scene.cycles.samples = 48
    scene.render.resolution_x = scene.render.resolution_y = 1080
    scene.render.filepath = os.path.join(OUT, "frames2", "f_")
    bpy.ops.render.render(animation=True)
