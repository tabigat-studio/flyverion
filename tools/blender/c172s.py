"""Procedural Cessna 172S model. Usage: python c172s.py <output_dir>   (needs the `bpy` module).

Aircraft coordinates used here: f = forward, r = right, u = up, metres, origin at the CG.
Blender: x = -r, y = -f, z = u (nose toward -Y, so the glTF export faces +Z).
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

OUT = Path(sys.argv[-1])


def B(f, r, u):
    return Vector((-r, -f, u))


def material(name, rgb, rough=0.45, metal=0.0, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes['Principled BSDF']
    n.inputs['Base Color'].default_value = (*rgb, 1)
    n.inputs['Roughness'].default_value = rough
    n.inputs['Metallic'].default_value = metal
    n.inputs['Alpha'].default_value = alpha
    if alpha < 1:
        m.surface_render_method = 'BLENDED'
    m.use_backface_culling = True
    return m


def mesh_object(name, verts, faces, mats, face_mat=None, origin=(0, 0, 0), parent=None, smooth=True):
    """verts are in aircraft coordinates; origin becomes the node pivot."""
    o = B(*origin)
    me = bpy.data.meshes.new(name)
    me.from_pydata([B(*v) - o for v in verts], [], faces)
    for m in mats:
        me.materials.append(m)
    for i, p in enumerate(me.polygons):
        p.material_index = face_mat[i] if face_mat else 0
        p.use_smooth = smooth
    # Box-projected UVs, one tile per 1.2 m, so panel lines and rivets have a real scale.
    layer = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        n = poly.normal
        axis = max(range(3), key=lambda i: abs(n[i]))
        a, b = [i for i in range(3) if i != axis]
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co + o
            layer.data[li].uv = (co[a] / 1.2, co[b] / 1.2)
    me.validate()
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.set_sharp_from_angle(angle=math.radians(38))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = o
    if parent:
        bpy.context.view_layer.update()
        ob.parent = parent
        ob.matrix_parent_inverse.identity()
        ob.location = o - parent.location
    return ob


def empty(name, origin=(0, 0, 0)):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = B(*origin)
    return ob


def loft(rings, cap=True):
    n = len(rings[0])
    verts = [v for ring in rings for v in ring]
    faces = []
    for i in range(len(rings) - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            faces.append((a, b, b + n, a + n))
    if cap:
        faces.append(tuple(range(n))[::-1])
        faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return verts, faces


def catmull(points, x):
    """Smooth interpolation of rows (x, a, b, ...) sorted by decreasing x."""
    i = 0
    while i < len(points) - 2 and x < points[i + 1][0]:
        i += 1
    p0, p1, p2, p3 = points[max(i - 1, 0)], points[i], points[i + 1], points[min(i + 2, len(points) - 1)]
    t = (p1[0] - x) / (p1[0] - p2[0])
    out = []
    for k in range(1, len(p1)):
        m1 = (p2[k] - p0[k]) * 0.5
        m2 = (p3[k] - p1[k]) * 0.5
        v = ((2 * t**3 - 3 * t**2 + 1) * p1[k] + (t**3 - 2 * t**2 + t) * m1
             + (-2 * t**3 + 3 * t**2) * p2[k] + (t**3 - t**2) * m2)
        out.append(min(max(v, min(p1[k], p2[k]) - 0.02), max(p1[k], p2[k]) + 0.02))
    return out


# --- fuselage -----------------------------------------------------------------
# f, half width, bottom, top
FUSELAGE = [
    (2.12, 0.27, -0.27, 0.27), (1.95, 0.42, -0.42, 0.36), (1.55, 0.52, -0.52, 0.42),
    (1.05, 0.55, -0.56, 0.47), (0.78, 0.56, -0.57, 0.52), (0.45, 0.565, -0.58, 0.76),
    (0.15, 0.565, -0.58, 0.93), (-0.60, 0.56, -0.58, 0.95), (-1.20, 0.52, -0.55, 0.88),
    (-1.75, 0.44, -0.47, 0.60), (-2.60, 0.30, -0.33, 0.39), (-3.80, 0.19, -0.15, 0.29),
    (-4.80, 0.11, -0.03, 0.25), (-5.55, 0.05, 0.05, 0.21),
]


def section(f, seg):
    w, lo, hi = catmull(FUSELAGE, f)
    mid, half = (hi + lo) / 2, (hi - lo) / 2
    ring = []
    for j in range(seg):
        t = 2 * math.pi * j / seg
        c, s = math.cos(t), math.sin(t)
        e = 2 / 2.7
        r = w * math.copysign(abs(c) ** e, c)
        u = mid + half * math.copysign(abs(s) ** e, s)
        if u > 0.45 and f < 0.8:  # tumblehome of the cabin windows
            r *= 1 - 0.22 * min(1, (u - 0.45) / 0.5)
        ring.append((f, r, u))
    return ring


def fuselage(detail, mats):
    n = int(120 * detail)
    top, bottom = FUSELAGE[0][0], FUSELAGE[-1][0]
    rings = [section(top + (bottom - top) * i / n, int(64 * detail)) for i in range(n + 1)]
    verts, faces = loft(rings)
    idx = []
    for face in faces:
        f = sum(verts[i][0] for i in face) / len(face)
        r = sum(verts[i][1] for i in face) / len(face)
        u = sum(verts[i][2] for i in face) / len(face)
        m = 0  # white paint
        windshield = 0.14 < f < 0.76 and u > 0.45 and not (abs(r) > 0.47 and u < 0.6)
        side = abs(r) > 0.30 and 0.34 < u < 0.80 and (-0.72 < f < 0.06 or -1.45 < f < -0.84)
        rear = -1.74 < f < -1.28 and u > 0.50 and abs(r) < 0.36
        if windshield or side or rear:
            m = 1
        elif -0.10 < u - 0.035 * (1 - f) < 0.02 and f < 1.9:
            m = 2  # blue stripe
        elif -0.19 < u - 0.035 * (1 - f) < -0.14 and f < 1.9:
            m = 3  # red stripe
        idx.append(m)
    mesh_object('fuselage', verts, faces, mats, idx)


def tube(name, points, radius, mat, seg=10, flat=1.0, parent=None):
    rings = []
    for i, p in enumerate(points):
        a = Vector(points[max(i - 1, 0)])
        b = Vector(points[min(i + 1, len(points) - 1)])
        d = (b - a).normalized()
        s = d.orthogonal().normalized()
        t = d.cross(s)
        rings.append([tuple(Vector(p) + (s * math.cos(q) + t * math.sin(q) * flat) * radius)
                      for q in (2 * math.pi * j / seg for j in range(seg))])
    v, fc = loft(rings)
    return mesh_object(name, v, fc, [mat], parent=parent)


# --- aerofoil surfaces ----------------------------------------------------------
def airfoil(x0, x1, n, thickness, camber=0.02, pos=0.4):
    """Closed NACA 4-digit outline between chord fractions x0..x1 as (x, z) pairs."""
    xs = [x0 + (x1 - x0) * (1 - math.cos(math.pi * i / n)) / 2 for i in range(n + 1)]

    def surf(x, sign):
        yt = 5 * thickness * (0.2969 * math.sqrt(x) - 0.126 * x - 0.3516 * x**2 + 0.2843 * x**3 - 0.1036 * x**4)
        yc = (camber / pos**2 * (2 * pos * x - x * x) if x < pos
              else camber / (1 - pos)**2 * (1 - 2 * pos + 2 * pos * x - x * x)) if camber else 0
        return (x, yc + sign * max(yt, 0.0015))

    return [surf(x, 1) for x in xs] + [surf(x, -1) for x in reversed(xs)]


def wing_station(r):
    a = abs(r)
    chord = 1.63 if a < 2.55 else 1.63 - (a - 2.55) / (5.5 - 2.55) * 0.50
    le = 0.46 - (1.63 - chord) * 0.35
    u = 0.93 + a * math.tan(math.radians(1.7))
    return le, chord, u, math.radians(1.5 - 3.0 * max(0, a - 2.55) / 2.95)


def wing_point(r, x, z):
    le, c, u, inc = wing_station(r)
    dx, dz = (x - 0.25) * c, z * c
    return (le - 0.25 * c - dx * math.cos(inc) + dz * math.sin(inc), r,
            u + dz * math.cos(inc) - dx * math.sin(inc))


def span(a, b, n):
    return [a + (b - a) * i / n for i in range(n + 1)]


def wing_piece(name, r0, r1, x0, x1, mats, detail, hinge_x=None, mat_index=0, parent=None):
    rings = [[wing_point(r, x, z) for x, z in airfoil(x0, x1, int(18 * detail), 0.12)]
             for r in span(r0, r1, max(2, int(abs(r1 - r0) * 4 * detail)))]
    v, f = loft(rings)
    origin = (0, 0, 0)
    if hinge_x is not None:
        origin = tuple((Vector(wing_point(r0, hinge_x, 0.0)) + Vector(wing_point(r1, hinge_x, 0.0))) / 2)
    ob = mesh_object(name, v, f, mats, [mat_index] * len(f), origin=origin, parent=parent)
    axis = None
    if hinge_x is not None:
        lo, hi = sorted((r0, r1))
        axis = Vector(wing_point(hi, hinge_x, 0)) - Vector(wing_point(lo, hinge_x, 0))
    return ob, axis


def build(detail):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    white = material('paint_white', (0.80, 0.81, 0.82), 0.28, 0.05)
    glass = material('glass', (0.03, 0.07, 0.10), 0.05, 0.2, 0.42)
    blue = material('paint_blue', (0.01, 0.07, 0.30), 0.25, 0.1)
    red = material('paint_red', (0.45, 0.015, 0.02), 0.3, 0.05)
    metal = material('metal', (0.55, 0.57, 0.60), 0.3, 0.85)
    dark = material('dark', (0.025, 0.025, 0.028), 0.7)
    rubber = material('rubber', (0.008, 0.008, 0.008), 0.9)
    trim = material('interior', (0.11, 0.10, 0.09), 0.85)
    hinges = {}

    def hinge(name, axis):
        a = axis.normalized()
        hinges[name] = [round(a[1], 5), round(a[2], 5), round(a[0], 5)]  # (right, up, forward)

    fuselage(detail, [white, glass, blue, red])

    # wing: centre and tips are full chord, flap and aileron regions are cut at the hinge
    for side, s in (('r', 1), ('l', -1)):
        wing_piece(f'wing_root_{side}', 0.0, s * 0.62, 0.0, 1.0, [white], detail)
        wing_piece(f'wing_flapbay_{side}', s * 0.62, s * 2.98, 0.0, 0.715, [white], detail)
        wing_piece(f'wing_ailbay_{side}', s * 2.98, s * 5.20, 0.0, 0.755, [white], detail)
        wing_piece(f'wing_tip_{side}', s * 5.20, s * 5.50, 0.0, 1.0, [blue], detail)
        _, a = wing_piece(f'flap_{side}', s * 0.63, s * 2.97, 0.72, 1.0, [white], detail, hinge_x=0.72)
        hinge(f'flap_{side}', a)
        _, a = wing_piece(f'aileron_{side}', s * 2.99, s * 5.19, 0.76, 1.0, [white], detail, hinge_x=0.76)
        hinge(f'aileron_{side}', a)
        top = wing_point(s * 2.7, 0.3, -0.03)
        tube(f'strut_{side}', [(0.12, s * 0.52, -0.50), top], 0.075, white, flat=0.35)

    # horizontal tail
    def h_point(r, x, z):
        k = abs(r) / 1.72
        c = 1.28 - 0.45 * k
        return (-4.55 - 0.22 * k - x * c, r, 0.20 + z * c)

    def h_piece(name, r0, r1, x0, x1, hinged=False):
        rings = [[h_point(r, x, z) for x, z in airfoil(x0, x1, int(12 * detail), 0.09, 0)]
                 for r in span(r0, r1, max(2, int(8 * detail)))]
        v, f = loft(rings)
        origin = tuple((Vector(h_point(r0, 0.6, 0)) + Vector(h_point(r1, 0.6, 0))) / 2) if hinged else (0, 0, 0)
        return mesh_object(name, v, f, [white], origin=origin)

    h_piece('stabilizer_r', 0.0, 1.72, 0.0, 0.595)
    h_piece('stabilizer_l', 0.0, -1.72, 0.0, 0.595)
    elev = empty('elevator', (h_point(0, 0.6, 0)[0], 0, 0.2))
    for side, s in (('r', 1), ('l', -1)):
        rings = [[h_point(r, x, z) for x, z in airfoil(0.6, 1.0, int(10 * detail), 0.09, 0)]
                 for r in span(s * 0.10, s * 1.70, max(2, int(8 * detail)))]
        v, f = loft(rings)
        mesh_object(f'elevator_{side}', v, f, [white], origin=(h_point(0, 0.6, 0)[0], 0, 0.2), parent=elev)
    hinge('elevator', Vector((0, 1, 0)))

    # vertical tail
    def v_station(u):
        k = (u - 0.20) / 1.27
        return -3.95 - 1.15 * k, 1.55 - 0.83 * k

    def v_point(u, x, z):
        le, c = v_station(u)
        return (le - x * c, z * c, u)

    def v_piece(name, u0, u1, x0, x1, mat, origin=(0, 0, 0)):
        rings = [[v_point(u, x, z) for x, z in airfoil(x0, x1, int(12 * detail), 0.09, 0)]
                 for u in span(u0, u1, max(2, int(8 * detail)))]
        v, f = loft(rings)
        return mesh_object(name, v, f, [mat], origin=origin)

    v_piece('fin', 0.18, 1.20, 0.0, 0.615, white)
    v_piece('fin_cap', 1.20, 1.47, 0.0, 0.615, blue)
    ro = tuple((Vector(v_point(0.22, 0.62, 0)) + Vector(v_point(1.45, 0.62, 0))) / 2)
    v_piece('rudder', 0.22, 1.45, 0.62, 1.0, blue, ro)
    hinge('rudder', Vector(v_point(1.45, 0.62, 0)) - Vector(v_point(0.22, 0.62, 0)))
    tube('dorsal', [(-2.9, 0, 0.36), (-4.0, 0, 0.42), (-4.35, 0, 0.62)], 0.045, white)

    # propeller and spinner
    prop = empty('propeller', (2.17, 0, 0))
    spin = [[(2.13 + d, rr * math.cos(q), rr * math.sin(q)) for q in (2 * math.pi * j / 32 for j in range(32))]
            for d, rr in ((0, 0.19), (0.08, 0.175), (0.16, 0.135), (0.22, 0.075), (0.245, 0.01))]
    v, f = loft(spin)
    mesh_object('spinner', v, f, [metal], origin=(2.17, 0, 0), parent=prop)
    for k, sgn in enumerate((1, -1)):
        rings, mats_idx = [], []
        for i in range(int(14 * detail) + 1):
            t = i / int(14 * detail)
            rad = 0.14 + t * 0.825
            chord = 0.09 + 0.085 * math.sin(math.pi * min(0.95, t * 0.85 + 0.1))
            chord *= 1 - max(0, t - 0.85) * 3
            pitch = math.atan(1.45 / (2 * math.pi * rad))
            ring = []
            for x, z in airfoil(0, 1, 8, 0.10):
                across, thick = (x - 0.4) * chord, z * chord
                ring.append((2.19 - across * math.sin(pitch) + thick * math.cos(pitch),
                             sgn * (across * math.cos(pitch) + thick * math.sin(pitch)), sgn * rad))
            rings.append(ring)
        v, f = loft(rings)
        n = len(rings[0])
        mats_idx = [1 if (i // n) >= len(rings) - 3 else 0 for i in range(len(f))]
        mesh_object(f'blade_{k}', v, f, [dark, white], mats_idx, origin=(2.17, 0, 0), parent=prop)
    for s in (1, -1):  # cooling inlets
        tube(f'inlet_{s}', [(2.05, s * 0.23, 0.11), (2.135, s * 0.23, 0.11)], 0.11, dark, flat=0.6)
    tube('exhaust', [(1.45, 0.22, -0.52), (1.35, 0.22, -0.68)], 0.045, metal)

    # landing gear
    def wheel(name, f0, r0, u0, radius, width, parent=None):
        def lathe(profile, seg):
            rings = [[(f0 + rr * math.cos(q), r0 + a, u0 + rr * math.sin(q)) for a, rr in profile]
                     for q in (2 * math.pi * j / seg for j in range(seg))]
            rings.append(rings[0])
            return loft(rings, cap=False)

        node = empty(name, (f0, r0, u0))
        h = width / 2
        for part, prof, mat in (
                ('tyre', [(-h * .7, radius * .55), (-h, radius * .72), (-h * .8, radius * .93), (-h * .35, radius),
                          (h * .35, radius), (h * .8, radius * .93), (h, radius * .72), (h * .7, radius * .55),
                          (-h * .7, radius * .55)], rubber),
                ('hub', [(-h * .75, 0.01), (-h * .75, radius * .56), (h * .75, radius * .56), (h * .75, 0.01),
                         (-h * .75, 0.01)], metal)):
            v, f = lathe(prof, int(28 * detail))
            mesh_object(f'{name}_{part}', v, f, [mat], origin=(f0, r0, u0), parent=node)
        for k in range(3):  # spokes make the rotation visible
            q = math.pi * k / 3
            tube(f'{name}_spoke{k}', [(f0 - math.cos(q) * radius * .5, r0 + h * .8, u0 - math.sin(q) * radius * .5),
                                      (f0 + math.cos(q) * radius * .5, r0 + h * .8, u0 + math.sin(q) * radius * .5)],
                 0.012, dark, seg=6)
            child = bpy.data.objects[f'{name}_spoke{k}']
            child.data.transform(__import__('mathutils').Matrix.Translation(-B(f0, r0, u0)))
            child.parent = node
        if parent:
            node.parent = parent
            node.location = B(f0, r0, u0) - parent.location
        return node

    for side, s in (('r', 1), ('l', -1)):
        tube(f'leg_{side}', [(-0.38, s * 0.40, -0.52), (-0.33, s * 0.80, -0.70), (-0.30, s * 1.19, -1.02)],
             0.055, white, flat=0.45)
        wheel(f'wheel_{side}', -0.30, s * 1.27, -1.03, 0.22, 0.14)
    nose = empty('nosegear', (1.35, 0, -0.55))
    for n_, pts, rad in (('nose_oleo', [(1.35, 0, -0.45), (1.35, 0, -0.85)], 0.05),
                         ('nose_forkr', [(1.35, 0, -0.80), (1.35, 0.09, -0.88), (1.35, 0.09, -1.07)], 0.025),
                         ('nose_forkl', [(1.35, 0, -0.80), (1.35, -0.09, -0.88), (1.35, -0.09, -1.07)], 0.025)):
        ob = tube(n_, pts, rad, metal)
        ob.data.transform(__import__('mathutils').Matrix.Translation(-B(1.35, 0, -0.55)))
        ob.parent = nose
    wheel('wheel_n', 1.35, 0, -1.07, 0.18, 0.11, parent=nose)

    # doors, antennas, lights
    for s in (1, -1):
        def on_skin(f, u, s=s):
            ring = section(f, 96)
            best = min((p for p in ring if p[1] * s > 0), key=lambda p: abs(p[2] - u))
            return (f, best[1] + s * 0.004, u)
        door = [(0.08, -0.45), (0.08, 0.30), (0.06, 0.82), (-0.74, 0.82), (-0.74, -0.45), (0.08, -0.45)]
        path = []
        for (f0, u0), (f1, u1) in zip(door, door[1:]):
            path += [on_skin(f0 + (f1 - f0) * i / 8, u0 + (u1 - u0) * i / 8) for i in range(8)]
        tube(f'door_{s}', path + [path[0]], 0.007, dark, seg=5)
        tube(f'handle_{s}', [on_skin(-0.60, 0.22), on_skin(-0.70, 0.22)], 0.015, metal)
    tube('antenna', [(-1.9, 0, 0.55), (-2.15, 0, 0.90)], 0.018, white, flat=0.3)
    tip = wing_point(5.52, 0.2, 0.0)
    for side, s, m in (('r', 1, material('nav_green', (0.0, 0.5, 0.1), 0.2)), ('l', -1, material('nav_red', (0.8, 0, 0), 0.2))):
        tube(f'navlight_{side}', [(tip[0], s * 5.50, tip[2]), (tip[0] - 0.12, s * 5.54, tip[2])], 0.03, m)

    # cockpit: its own group, the instrument face is drawn by the application
    cockpit = empty('cockpit')

    def block(name, f0, f1, half, u0, u1, mat, r=0.0):
        v = [(f, r + rr, u) for f in (f0, f1) for rr in (-half, half) for u in (u0, u1)]
        fc = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        ob = mesh_object(name, v, fc, [mat], smooth=False, parent=None)
        mod = ob.modifiers.new('bevel', 'BEVEL')
        mod.width, mod.segments = 0.025, 3
        ob.parent = cockpit
        return ob

    block('panel', 0.50, 0.56, 0.50, -0.02, 0.36, dark)
    block('glareshield', 0.42, 0.74, 0.50, 0.36, 0.41, dark)
    block('floor', -1.0, 0.55, 0.38, -0.50, -0.47, trim)
    for s in (1, -1):
        block(f'seat_{s}', -0.55, -0.10, 0.21, -0.30, -0.18, trim, s * 0.25)
        block(f'seatback_{s}', -0.66, -0.52, 0.21, -0.20, 0.48, trim, s * 0.25)
        block(f'sidewall_{s}', -0.95, 0.50, 0.012, -0.34, 0.28, trim, s * 0.495)
        tube(f'pillar_front_{s}', [(0.74, s * 0.53, 0.40), (0.18, s * 0.45, 0.92)], 0.024, trim, parent=cockpit)
        tube(f'pillar_mid_{s}', [(-0.78, s * 0.535, 0.30), (-0.78, s * 0.44, 0.92)], 0.035, trim, parent=cockpit)
        tube(f'sill_{s}', [(0.74, s * 0.535, 0.38), (-1.2, s * 0.52, 0.31)], 0.025, trim, parent=cockpit)
        tube(f'yoke_col_{s}', [(0.50, s * 0.25, 0.05), (0.28, s * 0.25, 0.05)], 0.022, metal, parent=cockpit)
        tube(f'yoke_{s}', [(0.27, s * 0.25 - 0.14, 0.13), (0.27, s * 0.25 - 0.11, 0.03), (0.27, s * 0.25 + 0.11, 0.03),
                           (0.27, s * 0.25 + 0.14, 0.13)], 0.018, dark, parent=cockpit)
    tube('header', [(0.18, -0.45, 0.92), (0.18, 0.45, 0.92)], 0.03, trim, parent=cockpit)
    return hinges


def export(path):
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', export_yup=True,
                              export_apply=True, export_texcoords=True)
    tris = 0
    dg = bpy.context.evaluated_depsgraph_get()
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            me = o.evaluated_get(dg).to_mesh()
            me.calc_loop_triangles()
            tris += len(me.loop_triangles)
    print(f'{path.name}: {tris} triangles, {path.stat().st_size // 1024} KiB')


OUT.mkdir(parents=True, exist_ok=True)
hinges = build(1.0)
export(OUT / 'c172s.glb')
(OUT / 'c172s.hinges.json').write_text(json.dumps(hinges, indent=1) + '\n')
build(0.5)
export(OUT / 'c172s_lod1.glb')
