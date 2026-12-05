"""Render Oscar's state poses as transparent PNGs for the web app.

Builds the scene with build_oscar.py, drops the loop animation, then sets each
pose and renders it from a fixed upper-body camera.

Run:
  blender -b -P pose_oscar.py -- [--out DIR] [--only rest,think] [--size 768]
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[argv.index("--out") + 1] if "--out" in argv else os.path.join(HERE, "poses")
ONLY = argv[argv.index("--only") + 1].split(",") if "--only" in argv else None
SIZE = int(argv[argv.index("--size") + 1]) if "--size" in argv else 768
os.makedirs(OUT, exist_ok=True)

# Build the character (no render flags: it only builds the scene and saves the .blend).
sys.argv = [sys.argv[0], "--", "--out", OUT]
ns = {"__file__": os.path.join(HERE, "build_oscar.py"), "__name__": "build"}
exec(compile(open(ns["__file__"]).read(), ns["__file__"], "exec"), ns)

R = math.radians
O = bpy.data.objects
scene = bpy.context.scene
for o in O:
    o.animation_data_clear()

hip, neck = O["Hip"], O["Neck"]
arms = {1: O["Shoulder.1"], -1: O["Shoulder.-1"]}
grip = O["StampGrip"]
brows = {sx: O[f"BrowPivot.{sx}"] for sx in (1, -1)}
gaze = {sx: O[f"Gaze.{sx}"] for sx in (1, -1)}
lids = {sx: O[f"Lid.{sx}"] for sx in (1, -1)}
eyeballs = {sx: O[f"EyeBall.{sx}"] for sx in (1, -1)}
eyes = O["Eyes"]
mouths = {"smile": [O["Mouth"]], "open": list(O["MouthOpen"].children), "frown": [O["MouthFrown"]]}
stamp_parts = list(grip.children)
for name in ("DeskTop", "Paper"):
    pass
set_dressing = [o for o in O if o.name.startswith(("DeskTop", "DeskLeg", "Paper", "Line", "Check"))
                or (o.parent and o.parent.name == "Mark")]


def make(name, mesh_op, material, **kw):
    mesh_op(**kw)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


# ---- props: magnifying glass and a sweat drop
GLASS = bpy.data.materials.new("Glass")
GLASS.use_nodes = True
gb = GLASS.node_tree.nodes["Principled BSDF"]
gb.inputs["Base Color"].default_value = (0.75, 0.88, 1, 1)
gb.inputs["Alpha"].default_value = 0.22
gb.inputs["Roughness"].default_value = 0.05
for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
    if hasattr(GLASS, attr):
        try:
            setattr(GLASS, attr, val)
        except TypeError:
            pass
BRASS = bpy.data.materials["StampInk"]
DROP = bpy.data.materials.new("Drop")
DROP.use_nodes = True
db = DROP.node_tree.nodes["Principled BSDF"]
db.inputs["Base Color"].default_value = (0.45, 0.75, 1, 1)
db.inputs["Roughness"].default_value = 0.05
db.inputs["Emission Color"].default_value = (0.3, 0.6, 1, 1)
db.inputs["Emission Strength"].default_value = 0.3

glass = bpy.data.objects.new("MagnifyingGlass", None)
scene.collection.objects.link(glass)
rim = make("GlassRim", bpy.ops.mesh.primitive_torus_add, BRASS,
           major_radius=0.24, minor_radius=0.03, major_segments=64, minor_segments=16)
rim.rotation_euler = (R(90), 0, 0)
rim.parent = glass
lens = make("GlassLens", bpy.ops.mesh.primitive_cylinder_add, GLASS, vertices=64, radius=0.235, depth=0.02)
lens.rotation_euler = (R(90), 0, 0)
lens.parent = glass
handle = make("GlassHandle", bpy.ops.mesh.primitive_cylinder_add, BRASS, vertices=32, radius=0.035, depth=0.4)
handle.parent = glass

drop = bpy.data.objects.new("SweatDrop", None)
scene.collection.objects.link(drop)
make("DropBall", bpy.ops.mesh.primitive_uv_sphere_add, DROP, radius=0.06).parent = drop
tip = make("DropTip", bpy.ops.mesh.primitive_cone_add, DROP, radius1=0.058, depth=0.11, location=(0, 0, 0.06))
tip.parent = drop
drop.location = (0.62, -0.5, 2.65)
drop.rotation_euler = (0, R(-20), 0)

props = {"glass": [glass, rim, lens, handle], "drop": [drop, *drop.children], "stamp": stamp_parts}


# ---- pose helpers
def aim_arm(sx, target):
    """Point arm sx so its hand heads toward a world-space target."""
    bpy.context.view_layer.update()
    sh = arms[sx]
    origin = sh.matrix_world.translation
    d = hip.matrix_world.to_3x3().inverted() @ (Vector(target) - origin)
    q = d.to_track_quat("-Z", "Y")
    sh.rotation_mode = "QUATERNION"
    sh.rotation_quaternion = q
    if sx == -1:  # keep the stamp upright in the hand
        grip.rotation_mode = "QUATERNION"
        grip.rotation_quaternion = (hip.matrix_world.to_quaternion() @ q).inverted()


def cyl_between(o, a, b):
    a, b = Vector(a), Vector(b)
    o.location = (a + b) / 2
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = (b - a).to_track_quat("Z", "Y")
    o.scale = (1, 1, (b - a).length / 0.4)


def reset():
    hip.location = (0, 0, 0.8)
    hip.rotation_euler = (0, 0, 0)
    neck.rotation_euler = (0, 0, 0)
    eyes.scale = (1, 1, 1)
    for sx in (1, -1):
        brows[sx].location.z = 0.2
        brows[sx].rotation_euler = (R(-10), R(-8 * sx), 0)
        gaze[sx].location = (0, 0, 0)
        lids[sx].location.z = 0.075
        lids[sx].rotation_euler = (0, 0, 0)
        eyeballs[sx].scale = (1.12, 1.12, 1.12)
    for o in set_dressing:
        o.hide_render = True
    for group in props.values():
        for o in group:
            o.hide_render = True


def show(*names):
    for n in names:
        for o in props[n]:
            o.hide_render = False


def set_mouth(kind):
    for k, objs in mouths.items():
        for o in objs:
            o.hide_render = k != kind


def look(x, z):
    for sx in (1, -1):
        gaze[sx].location = (x, 0, z)


def head(rx=0, ry=0, rz=0):
    neck.rotation_euler = (R(rx), R(ry), R(rz))


# ---- the poses, keyed by app state
def p_rest():
    set_mouth("smile")
    aim_arm(1, (0.78, -0.1, 0.95))
    aim_arm(-1, (-0.78, -0.1, 0.95))
    head(0, 4, 3)


def p_hello():
    # Open arms, both low. A single straight arm raised beside the head reads as a salute.
    set_mouth("open")
    aim_arm(1, (1.25, -0.5, 1.35))
    aim_arm(-1, (-1.25, -0.5, 1.35))
    head(-4, 6, 0)
    for sx in (1, -1):
        brows[sx].location.z = 0.25


def p_think():
    set_mouth("smile")
    O["Mouth"].scale = (0.6, 0.7, 0.6)
    aim_arm(-1, (-0.12, -0.62, 1.78))
    aim_arm(1, (0.1, -0.65, 1.15))
    head(-8, -8, -6)
    look(0.035, 0.045)
    brows[1].location.z = 0.27
    brows[1].rotation_euler = (R(-10), R(4), 0)
    for sx in (1, -1):
        lids[sx].location.z = 0.06


def p_search():
    set_mouth("open")
    show("glass")
    hip.rotation_euler = (R(8), 0, 0)
    head(8, 0, -4)
    bpy.context.view_layer.update()
    lens_c = Vector((-0.24, -1.05, 2.27))
    aim_arm(-1, (-0.42, -0.85, 1.85))
    aim_arm(1, (0.78, -0.1, 0.95))
    bpy.context.view_layer.update()
    hand = O["Hand.-1"].matrix_world.translation.copy()
    glass.location = lens_c
    bottom = lens_c + Vector((0, 0, -0.26))
    cyl_between(handle, bottom - glass.location, hand - glass.location)
    eyeballs[-1].scale = (1.5, 1.5, 1.5)  # magnified behind the lens
    look(0, -0.02)
    for sx in (1, -1):
        brows[sx].location.z = 0.26


def p_stamp():
    set_mouth("smile")
    show("stamp")
    aim_arm(-1, (-1.05, -0.45, 2.55))
    aim_arm(1, (0.72, -0.05, 1.05))
    head(-4, 10, 5)
    brows[-1].location.z = 0.28
    brows[-1].rotation_euler = (R(-10), R(-2), 0)
    for sx in (1, -1):
        lids[sx].location.z = 0.055


def p_worried():
    set_mouth("frown")
    show("drop")
    aim_arm(-1, (-0.45, -0.8, 2.05))
    aim_arm(1, (0.45, -0.8, 2.05))
    head(4, -6, -4)
    look(-0.02, 0)
    for sx in (1, -1):
        brows[sx].location.z = 0.25
        brows[sx].rotation_euler = (R(-10), R(18 * sx), 0)
        lids[sx].location.z = 0.11
        eyeballs[sx].scale = (1.18, 1.18, 1.2)


def p_talk():
    set_mouth("open")
    O["MouthOpen"].scale = (0.85, 1, 0.75)
    aim_arm(1, (0.62, -0.85, 1.4))
    aim_arm(-1, (-0.78, -0.1, 0.95))
    head(0, 6, 4)
    brows[1].location.z = 0.23


def p_celebrate():
    set_mouth("open")
    aim_arm(1, (0.95, -0.25, 2.9))
    aim_arm(-1, (-0.95, -0.25, 2.9))
    head(-6, 0, 0)
    hip.location.z = 0.84
    for sx in (1, -1):
        brows[sx].location.z = 0.26


POSES = {"rest": p_rest, "hello": p_hello, "think": p_think, "search": p_search,
         "stamp": p_stamp, "worried": p_worried, "talk": p_talk, "celebrate": p_celebrate}

# ---- camera: upper body, square, transparent
cam = scene.camera
target = O["CamTarget"]
target.location = (0, 0, 2.12)
cam.location = (-2.0, -8.8, 2.45)
cam.data.lens = 92
scene.render.resolution_x = scene.render.resolution_y = SIZE
scene.render.film_transparent = True
scene.frame_set(1)

for name, fn in POSES.items():
    if ONLY and name not in ONLY:
        continue
    reset()
    O["Mouth"].scale = (1, 0.7, 1)
    O["MouthOpen"].scale = (1, 1, 1)
    fn()
    bpy.context.view_layer.update()
    scene.render.filepath = os.path.join(OUT, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print("POSE", name)
