"""
FULGOR: Guardiano dei Cieli - generatore procedurale degli asset 3D (Blender).

Costruisce tutti i modelli del gioco con l'API Python di Blender (bpy) e li
esporta in glTF binario (.glb) dentro assets/models/.

Uso con Blender installato:
    blender -b -P blender/build_assets.py -- --out assets/models [--preview DIR]

Uso con il modulo bpy (pip install bpy):
    python blender/build_assets.py --out assets/models [--preview DIR]

Modelli prodotti:
    fulgor.glb    armatura del protagonista, a nodi articolati (spalle, gomiti,
                  polsi, anche, ginocchia, caviglie) + empties FX_* per i propulsori
    drone.glb     drone nemico con 4 rotori separati (Rotor_0..3) e bocche da fuoco
    city_kit.glb  edifici modulari (Bldg_*), torre quartier generale (HQ), alberi,
                  con collisori COL_* (empties a forma di cubo) e punto SPAWN
    props.glb     nucleo energetico (Core) e anello per le gare (Ring)

Convenzioni: Z in alto, il fronte dei modelli guarda +Y (diventa -Z in glTF/three.js).
"""

import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

# ---------------------------------------------------------------------------
# Argomenti
# ---------------------------------------------------------------------------

argv = sys.argv
argv = argv[argv.index("--") + 1:] if "--" in argv else argv[1:]


def _arg(flag, default=None):
    if flag in argv:
        i = argv.index(flag)
        if i + 1 < len(argv):
            return argv[i + 1]
    return default


ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.abspath(_arg("--out", os.path.join(ROOT, "assets", "models")))
PREVIEW_DIR = _arg("--preview")
TEX_DIR = os.path.join(ROOT, "blender", "textures")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)

RNG = np.random.default_rng(7)

# ---------------------------------------------------------------------------
# Scena e materiali
# ---------------------------------------------------------------------------


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    return scene


def _bsdf(mat):
    try:
        mat.use_nodes = True  # deprecato in Blender 5, innocuo
    except Exception:
        pass
    for node in mat.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            return node
    return mat.node_tree.nodes.new("ShaderNodeBsdfPrincipled")


def make_material(name, color, metallic=0.0, rough=0.5, emission=None,
                  strength=1.0, base_tex=None, emit_tex=None, coat=None):
    mat = bpy.data.materials.new(name)
    bsdf = _bsdf(mat)
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    if coat is not None:
        # vernice lucida sopra il metallo (KHR_materials_clearcoat)
        bsdf.inputs["Coat Weight"].default_value = coat[0]
        bsdf.inputs["Coat Roughness"].default_value = coat[1]
    nt = mat.node_tree
    if base_tex is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = base_tex
        if color != (1.0, 1.0, 1.0):
            # tinta: moltiplica la texture per il colore (esportato come baseColorFactor)
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            nt.links.new(tex.outputs["Color"], mix.inputs[6])
            mix.inputs[7].default_value = (*color, 1.0)
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if emission is not None or emit_tex is not None:
        bsdf.inputs["Emission Color"].default_value = (*(emission or (1, 1, 1)), 1.0)
        bsdf.inputs["Emission Strength"].default_value = strength
        if emit_tex is not None:
            etex = nt.nodes.new("ShaderNodeTexImage")
            etex.image = emit_tex
            nt.links.new(etex.outputs["Color"], bsdf.inputs["Emission Color"])
    return mat


# ---------------------------------------------------------------------------
# Costruttore di mesh (bmesh) con indici materiale e UV
# ---------------------------------------------------------------------------

FACADE_U = 24.0   # 8 moduli finestra da 3 m
FACADE_V = 28.8   # 8 piani da 3.6 m


def uv_box(face, uv_layer, su=1.0, sv=1.0):
    n = face.normal
    ax = max(range(3), key=lambda i: abs(n[i]))
    for loop in face.loops:
        c = loop.vert.co
        if ax == 2:
            loop[uv_layer].uv = (c.x / su, c.y / su)
        elif ax == 0:
            loop[uv_layer].uv = ((c.y if n.x > 0 else -c.y) / su, c.z / sv)
        else:
            loop[uv_layer].uv = ((-c.x if n.y > 0 else c.x) / su, c.z / sv)


def uv_cyl(face, uv_layer, radius, su=1.0, sv=1.0):
    if abs(face.normal.z) > 0.7:
        uv_box(face, uv_layer, su, sv)
        return
    angs = [math.atan2(l.vert.co.y, l.vert.co.x) for l in face.loops]
    if max(angs) - min(angs) > math.pi:
        angs = [a + 2 * math.pi if a < 0 else a for a in angs]
    for loop, a in zip(face.loops, angs):
        loop[uv_layer].uv = (a * radius / su, loop.vert.co.z / sv)


class Builder:
    def __init__(self, materials):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.materials = materials
        self.used = []

    def _mi(self, name):
        if name not in self.used:
            self.used.append(name)
        return self.used.index(name)

    def _finish(self, before, mat, smooth, uv):
        new_faces = [f for f in self.bm.faces if f not in before]
        mi = self._mi(mat)
        for f in new_faces:
            f.material_index = mi
            f.smooth = smooth
            f.normal_update()
        for f in new_faces:
            if uv is None:
                uv_box(f, self.uv, 1.0, 1.0)
            elif uv[0] == "box":
                uv_box(f, self.uv, uv[1], uv[2])
            elif uv[0] == "cyl":
                uv_cyl(f, self.uv, uv[1], uv[2], uv[3])
        return new_faces

    @staticmethod
    def _matrix(loc, rot):
        return Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4()

    def box(self, size, loc=(0, 0, 0), mat="Gunmetal", rot=(0, 0, 0),
            taper_top=(1, 1), taper_bot=(1, 1), smooth=True, uv=None):
        before = set(self.bm.faces)
        verts = bmesh.ops.create_cube(self.bm, size=1.0)["verts"]
        for v in verts:
            x, y, z = v.co
            t = taper_top if z > 0 else taper_bot
            v.co = Vector((x * t[0] * size[0], y * t[1] * size[1], z * size[2]))
        bmesh.ops.transform(self.bm, matrix=self._matrix(loc, rot), verts=verts)
        return self._finish(before, mat, smooth, uv)

    def cyl(self, r1, r2, depth, loc=(0, 0, 0), mat="Gunmetal", rot=(0, 0, 0),
            segs=16, smooth=True, uv=None):
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segs,
                              radius1=r1, radius2=r2, depth=depth,
                              matrix=self._matrix(loc, rot))
        return self._finish(before, mat, smooth, uv)

    def sphere(self, r, loc=(0, 0, 0), mat="Dark", scale=(1, 1, 1), segs=(16, 8),
               smooth=True, rot=(0, 0, 0)):
        before = set(self.bm.faces)
        m = self._matrix(loc, rot) @ Matrix.Diagonal((*scale, 1.0))
        bmesh.ops.create_uvsphere(self.bm, u_segments=segs[0], v_segments=segs[1],
                                  radius=r, matrix=m)
        return self._finish(before, mat, smooth, None)

    def ico(self, r, loc=(0, 0, 0), mat="Foliage", subdiv=1, scale=(1, 1, 1), smooth=False):
        before = set(self.bm.faces)
        m = Matrix.Translation(Vector(loc)) @ Matrix.Diagonal((*scale, 1.0))
        bmesh.ops.create_icosphere(self.bm, subdivisions=subdiv, radius=r, matrix=m)
        return self._finish(before, mat, smooth, None)

    def torus(self, R, r, loc=(0, 0, 0), mat="Trim", rot=(0, 0, 0), segs=(32, 8), smooth=True):
        before = set(self.bm.faces)
        m = self._matrix(loc, rot)
        su, sv = segs
        rings = []
        for i in range(su):
            a = 2 * math.pi * i / su
            ring = []
            for j in range(sv):
                b = 2 * math.pi * j / sv
                p = Vector(((R + r * math.cos(b)) * math.cos(a),
                            (R + r * math.cos(b)) * math.sin(a),
                            r * math.sin(b)))
                ring.append(self.bm.verts.new(m @ p))
            rings.append(ring)
        for i in range(su):
            for j in range(sv):
                self.bm.faces.new((rings[i][j], rings[(i + 1) % su][j],
                                   rings[(i + 1) % su][(j + 1) % sv], rings[i][(j + 1) % sv]))
        return self._finish(before, mat, smooth, None)

    # --- superfici scolpite: sezioni a superellisse lungo Z ------------------
    # Una sezione è (z, mezza_larghezza, mezza_profondità[, cy[, cx]]).
    # Gli angoli sono in gradi: 0 = +X (destra), 90 = +Y (fronte), 270 = retro.

    @staticmethod
    def _ring(sec, angs, n, grow=1.0, inset=0.0):
        z, hw, hd = sec[0], sec[1], sec[2]
        cy = sec[3] if len(sec) > 3 else 0.0
        cx = sec[4] if len(sec) > 4 else 0.0
        hw, hd = hw * grow - inset, hd * grow - inset
        se = lambda c: math.copysign(abs(c) ** (2.0 / n), c)
        return [Vector((cx + hw * se(math.cos(a)), cy + hd * se(math.sin(a)), z)) for a in angs]

    def loft(self, secs, mat="Cobalt", segs=24, n=2.4, loc=(0, 0, 0), rot=(0, 0, 0),
             cap=(True, True), grow=1.0, smooth=True):
        """Guscio chiuso che passa per le sezioni (arti, busto, elmo)."""
        before = set(self.bm.faces)
        M = self._matrix(loc, rot)
        angs = [2 * math.pi * i / segs for i in range(segs)]
        rings = [[self.bm.verts.new(M @ p) for p in self._ring(sc, angs, n, grow)] for sc in secs]
        for a, b in zip(rings, rings[1:]):
            for j in range(segs):
                k = (j + 1) % segs
                self.bm.faces.new((a[j], a[k], b[k], b[j]))
        caps = []
        if cap[0]:
            caps.append(self.bm.faces.new(list(reversed(rings[0]))))
        if cap[1]:
            caps.append(self.bm.faces.new(rings[-1]))
        faces = self._finish(before, mat, smooth, None)
        for f in caps:
            f.smooth = False
            for e in f.edges:
                e.smooth = False
        return faces

    def plate(self, secs, a0, a1, th=0.012, mat="Gunmetal", segs=10, n=2.4, grow=1.0,
              loc=(0, 0, 0), rot=(0, 0, 0)):
        """Piastra d'armatura con spessore che segue la superficie tra gli angoli a0..a1."""
        before = set(self.bm.faces)
        M = self._matrix(loc, rot)
        angs = [math.radians(a0 + (a1 - a0) * i / segs) for i in range(segs + 1)]
        outer = [[self.bm.verts.new(M @ p) for p in self._ring(sc, angs, n, grow)] for sc in secs]
        inner = [[self.bm.verts.new(M @ p) for p in self._ring(sc, angs, n, grow, th)] for sc in secs]
        for i in range(len(secs) - 1):
            for j in range(segs):
                self.bm.faces.new((outer[i][j], outer[i][j + 1], outer[i + 1][j + 1], outer[i + 1][j]))
                self.bm.faces.new((inner[i][j], inner[i + 1][j], inner[i + 1][j + 1], inner[i][j + 1]))
            for j in (0, segs):
                self.bm.faces.new((outer[i][j], outer[i + 1][j], inner[i + 1][j], inner[i][j]))
        for i in (0, len(secs) - 1):
            for j in range(segs):
                self.bm.faces.new((outer[i][j], inner[i][j], inner[i][j + 1], outer[i][j + 1]))
        return self._finish(before, mat, True, None)

    def build(self, name, parent=None, location=(0, 0, 0), rotation=(0, 0, 0),
              bevel=None):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for mname in self.used:
            mesh.materials.append(self.materials[mname])
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        obj.parent = parent
        obj.location = location
        obj.rotation_euler = rotation
        if bevel:
            mod = obj.modifiers.new("Bevel", "BEVEL")
            mod.width = bevel
            mod.segments = 2
            mod.limit_method = "ANGLE"
            mod.angle_limit = math.radians(35)
            mod.harden_normals = True
        return obj


def empty(name, parent=None, location=(0, 0, 0), rotation=(0, 0, 0),
          scale=(1, 1, 1), kind="PLAIN_AXES"):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = kind
    obj.empty_display_size = 0.1 if kind == "PLAIN_AXES" else 1.0
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    obj.location = location
    obj.rotation_euler = rotation
    obj.scale = scale
    return obj


def export_glb(path, texcoords=True):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_texcoords=texcoords,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_extras=False,
        export_image_format="AUTO",
    )
    size = os.path.getsize(path) / 1024
    print(f"  -> {os.path.relpath(path, ROOT)} ({size:.0f} KiB)")


# ---------------------------------------------------------------------------
# Armatura FULGOR Mk-II
# ---------------------------------------------------------------------------

def suit_materials():
    return {
        # vernice blu cobalto metallizzata con trasparente lucido
        "Cobalt": make_material("Cobalt", (0.03, 0.10, 0.42), 0.75, 0.32, coat=(1.0, 0.06)),
        "Gunmetal": make_material("Gunmetal", (0.12, 0.13, 0.15), 1.0, 0.3),
        "Trim": make_material("Trim", (0.80, 0.82, 0.86), 1.0, 0.16),
        "Dark": make_material("Dark", (0.022, 0.024, 0.028), 0.35, 0.62),
        "Visor": make_material("Visor", (0.01, 0.015, 0.02), 1.0, 0.06),
        "Glow": make_material("Glow", (0.02, 0.05, 0.06), 0.0, 0.4,
                              emission=(0.35, 0.95, 1.0), strength=6.0),
    }


def build_suit():
    """Armatura a guscio scolpito: sezioni a superellisse, piastre sovrapposte,
    linee luminose. Le articolazioni hanno gli stessi perni del gioco."""
    reset_scene()
    M = suit_materials()
    BV = 0.004
    root = empty("Aegis")

    def glow_line(b, secs, ang, half=3.5, grow=1.03, cx=0.0):
        secs = [(*sc[:3], sc[3] if len(sc) > 3 else 0.0, cx) for sc in secs]
        b.plate(secs, ang - half, ang + half, th=0.006, mat="Glow", segs=2, grow=grow)

    # ---- Bacino --------------------------------------------------------------
    b = Builder(M)
    b.loft([(-0.17, 0.10, 0.075), (-0.12, 0.15, 0.10), (-0.02, 0.165, 0.11),
            (0.06, 0.145, 0.10), (0.11, 0.12, 0.085)], "Dark", n=2.6)
    b.loft([(0.0, 0.172, 0.118), (0.058, 0.164, 0.113)], "Gunmetal", n=3.0, segs=32)
    b.loft([(0.024, 0.176, 0.121), (0.034, 0.176, 0.121)], "Glow", n=3.0, segs=32)
    hip = [(-0.15, 0.07, 0.10), (-0.08, 0.115, 0.118), (-0.005, 0.15, 0.122)]
    b.plate(hip, 55, 125, th=0.016, mat="Cobalt", n=2.6)
    side = [(-0.14, 0.15, 0.105), (-0.06, 0.176, 0.12), (0.0, 0.18, 0.122)]
    b.plate(side, -32, 32, th=0.016, mat="Cobalt", n=2.6)
    b.plate(side, 148, 212, th=0.016, mat="Cobalt", n=2.6)
    b.plate(side, 228, 312, th=0.016, mat="Gunmetal", n=2.6)
    for s in (-1, 1):
        b.sphere(0.07, (s * 0.12, 0, -0.08), "Dark")
    pelvis = b.build("Pelvis", root, bevel=BV)

    # ---- Busto ---------------------------------------------------------------
    b = Builder(M)
    b.loft([(-0.02, 0.13, 0.092), (0.10, 0.118, 0.088), (0.22, 0.145, 0.10)], "Dark", n=2.6)
    for i in range(3):
        z0 = 0.012 + i * 0.066
        hw, hd = 0.12 + 0.01 * i, 0.097 + 0.006 * i
        b.plate([(z0, hw, hd, 0.006), (z0 + 0.054, hw + 0.006, hd + 0.005, 0.006)],
                38, 142, th=0.014, mat="Gunmetal", n=2.8)
    obl = [(0.0, 0.135, 0.098), (0.1, 0.128, 0.094), (0.2, 0.155, 0.106)]
    b.plate(obl, -38, 38, th=0.014, mat="Cobalt", n=2.6)
    b.plate(obl, 142, 218, th=0.014, mat="Cobalt", n=2.6)
    chest = [(0.19, 0.15, 0.105, 0.0), (0.26, 0.19, 0.13, 0.008), (0.34, 0.225, 0.15, 0.012),
             (0.43, 0.24, 0.155, 0.01), (0.50, 0.235, 0.145, 0.0), (0.555, 0.2, 0.125, -0.005),
             (0.59, 0.14, 0.09, -0.01)]
    b.loft(chest, "Cobalt", segs=40, n=2.5)
    pec = [(0.33, 0.228, 0.152, 0.012), (0.42, 0.243, 0.157, 0.01), (0.5, 0.238, 0.147, 0.0),
           (0.545, 0.208, 0.128, -0.004)]
    b.plate(pec, 50, 83, th=0.014, mat="Trim", n=2.5, grow=1.03, segs=8)
    b.plate(pec, 97, 130, th=0.014, mat="Trim", n=2.5, grow=1.03, segs=8)
    b.plate(chest[1:6], 222, 318, th=0.014, mat="Gunmetal", n=2.5, grow=1.025, segs=12)
    for s in (-1, 1):   # costole laterali luminose
        for k in range(3):
            z = 0.27 + k * 0.05
            a = 8 if s > 0 else 172
            glow_line(b, [(z, 0.2 + 0.012 * k, 0.137, 0.008), (z + 0.018, 0.204 + 0.012 * k, 0.139, 0.008)],
                      a, half=18, grow=1.01)
    glow_line(b, [chest[0], chest[1], (0.34, 0.225, 0.15, 0.012)], 90, half=2.5, grow=1.02)
    # nucleo energetico esagonale
    b.cyl(0.072, 0.064, 0.05, (0, 0.158, 0.405), "Trim", rot=(math.radians(90), 0, 0), segs=6)
    b.cyl(0.05, 0.05, 0.05, (0, 0.17, 0.405), "Glow", rot=(math.radians(90), 0, 0), segs=6)
    b.cyl(0.02, 0.02, 0.054, (0, 0.172, 0.405), "Trim", rot=(math.radians(90), 0, 0), segs=6)
    b.loft([(0.56, 0.17, 0.118), (0.6, 0.125, 0.092), (0.625, 0.088, 0.074)], "Trim", n=2.4, segs=32)
    torso = b.build("Torso", pelvis, location=(0, 0, 0.08), bevel=BV)
    empty("FX_Chest", torso, (0, 0.2, 0.405), (math.radians(90), 0, 0))

    # ---- Zaino propulsori con alette apribili --------------------------------
    b = Builder(M)
    pack = [(-0.17, 0.11, 0.04, 0.005), (-0.1, 0.14, 0.05, 0.005), (0.08, 0.15, 0.052, 0.005),
            (0.16, 0.12, 0.045, 0.005), (0.2, 0.06, 0.03, 0.005)]
    b.loft(pack, "Gunmetal", segs=32, n=3.0)
    b.plate(pack[:4], 215, 325, th=0.012, mat="Cobalt", n=3.0, grow=1.06, segs=12)
    glow_line(b, pack[1:4], 270, half=3, grow=1.1)
    for s in (-1, 1):
        x = s * 0.1
        b.loft([(-0.25, 0.048, 0.048, -0.045, x), (-0.2, 0.056, 0.056, -0.045, x), (0.0, 0.05, 0.05, -0.045, x),
                (0.1, 0.034, 0.034, -0.045, x), (0.13, 0.012, 0.012, -0.045, x)], "Gunmetal", segs=20, n=2.0)
        b.loft([(-0.29, 0.058, 0.058, -0.045, x), (-0.25, 0.05, 0.05, -0.045, x)], "Trim", segs=20, n=2.0)
        b.cyl(0.042, 0.042, 0.012, (x, -0.045, -0.292), "Glow", segs=20)
        glow_line(b, [(-0.18, 0.056, 0.056, -0.045), (0.0, 0.05, 0.05, -0.045)], 0 if s > 0 else 180,
                  half=6, grow=1.06, cx=x)
    backpack = b.build("Backpack", torso, location=(0, -0.2, 0.4), bevel=BV)
    for s, side in ((-1, "L"), (1, "R")):
        empty(f"FX_Back_{side}", backpack, (s * 0.1, -0.045, -0.31))
        b = Builder(M)
        b.box((0.075, 0.016, 0.44), (s * 0.022, 0, -0.22), "Cobalt", taper_bot=(0.3, 0.6))
        b.box((0.01, 0.02, 0.36), (s * 0.052, 0, -0.18), "Glow", taper_bot=(0.4, 0.8),
              rot=(0, math.radians(-s * 4.5), 0))
        b.cyl(0.022, 0.022, 0.03, (0, 0, 0), "Trim", rot=(math.radians(90), 0, 0), segs=12)
        b.build(f"Wing_{side}", backpack, location=(s * 0.12, -0.035, 0.13),
                rotation=(0, -s * 0.22, 0), bevel=0.002)

    # ---- Testa: elmo affusolato, mascella argento, visiera a specchio -----------
    b = Builder(M)
    b.loft([(0.0, 0.066, 0.066), (0.08, 0.058, 0.062), (0.11, 0.06, 0.066)], "Dark", segs=20, n=2.2)
    helm = [(0.07, 0.072, 0.084, 0.0), (0.10, 0.092, 0.108, 0.01), (0.15, 0.102, 0.124, 0.012),
            (0.21, 0.105, 0.128, 0.006), (0.26, 0.098, 0.122, -0.004), (0.30, 0.082, 0.104, -0.012),
            (0.325, 0.052, 0.07, -0.018), (0.337, 0.012, 0.018, -0.018)]
    b.loft(helm, "Cobalt", segs=36, n=2.5)
    jaw = [(0.055, 0.04, 0.07, 0.03), (0.08, 0.074, 0.098, 0.022), (0.115, 0.097, 0.118, 0.016),
           (0.155, 0.104, 0.127, 0.013)]
    b.plate(jaw, 40, 140, th=0.014, mat="Trim", n=2.6, grow=1.03, segs=14)
    b.plate([(0.152, 0.104, 0.127, 0.013), (0.18, 0.106, 0.129, 0.01), (0.212, 0.106, 0.129, 0.007)],
            36, 144, th=0.01, mat="Visor", n=2.5, grow=1.045, segs=16)
    b.plate([(0.153, 0.104, 0.127, 0.013), (0.161, 0.105, 0.128, 0.012)], 50, 130, th=0.006,
            mat="Glow", n=2.5, grow=1.065, segs=12)
    b.plate([(0.212, 0.106, 0.129, 0.007), (0.235, 0.104, 0.127, 0.004), (0.25, 0.1, 0.123, 0.0)],
            48, 132, th=0.012, mat="Gunmetal", n=2.5, grow=1.04, segs=12)
    b.box((0.016, 0.24, 0.03), (0, -0.02, 0.33), "Trim", taper_top=(0.5, 0.9), rot=(math.radians(-4), 0, 0))
    for s in (-1, 1):
        b.cyl(0.038, 0.034, 0.03, (s * 0.103, -0.012, 0.18), "Gunmetal", rot=(0, math.radians(90), 0), segs=16)
        b.cyl(0.022, 0.022, 0.034, (s * 0.105, -0.012, 0.18), "Glow", rot=(0, math.radians(90), 0), segs=16)
    b.build("Head", torso, location=(0, 0, 0.60), bevel=BV * 0.6)

    # ---- Braccia ---------------------------------------------------------------
    for s, side in ((1, "R"), (-1, "L")):
        b = Builder(M)
        cx = s * 0.03
        b.sphere(0.075, (0, 0, 0), "Dark")
        cx = s * 0.022
        paul = [(-0.11, 0.08, 0.088, 0, cx), (-0.05, 0.096, 0.096, 0, cx), (0.0, 0.098, 0.092, 0, cx),
                (0.04, 0.088, 0.08, -0.004, cx), (0.065, 0.062, 0.056, -0.006, cx), (0.075, 0.018, 0.018, -0.006, cx)]
        b.loft(paul, "Cobalt", segs=28, n=2.6)
        b.plate([(-0.06, 0.098, 0.098, 0, cx), (0.0, 0.1, 0.094, 0, cx), (0.04, 0.09, 0.082, -0.004, cx)],
                -60 if s > 0 else 120, 60 if s > 0 else 240, th=0.012, mat="Gunmetal", n=2.6, grow=1.03, segs=12)
        b.loft([(-0.128, 0.082, 0.09, 0, cx), (-0.104, 0.086, 0.093, 0, cx)], "Trim", segs=28, n=2.6)
        glow_line(b, [(-0.09, 0.09, 0.094), (-0.065, 0.094, 0.097)], 0 if s > 0 else 180, half=50, grow=1.035, cx=cx)
        b.loft([(-0.06, 0.06, 0.065), (-0.3, 0.05, 0.055)], "Dark", segs=20, n=2.2)
        b.loft([(-0.13, 0.068, 0.072), (-0.2, 0.073, 0.076), (-0.27, 0.062, 0.066)], "Gunmetal", segs=24, n=2.4)
        b.loft([(-0.272, 0.06, 0.064), (-0.298, 0.056, 0.059)], "Trim", segs=24, n=2.4)
        arm = b.build(f"Arm_{side}", torso, location=(s * 0.31, 0, 0.50), bevel=BV)

        b = Builder(M)
        b.sphere(0.055, (0, 0, 0), "Dark")
        b.plate([(0.035, 0.058, 0.06), (-0.02, 0.066, 0.068), (-0.07, 0.062, 0.066)], 222, 318, th=0.012,
                mat="Gunmetal", n=2.4, grow=1.04, segs=8)
        gaunt = [(-0.03, 0.056, 0.06), (-0.08, 0.07, 0.074), (-0.16, 0.068, 0.07), (-0.22, 0.056, 0.058),
                 (-0.245, 0.05, 0.052)]
        b.loft(gaunt, "Cobalt", segs=28, n=2.6)
        glow_line(b, gaunt[1:4], 0 if s > 0 else 180, half=4, grow=1.03)
        b.loft([(-0.232, 0.058, 0.06), (-0.27, 0.05, 0.053)], "Trim", segs=24, n=2.6)
        fore = b.build(f"Forearm_{side}", arm, location=(0, 0, -0.31), bevel=BV)

        b = Builder(M)
        b.sphere(0.04, (0, 0, 0), "Dark", segs=(12, 6))
        palm = [(-0.005, 0.04, 0.024), (-0.05, 0.049, 0.028), (-0.1, 0.046, 0.024)]
        b.loft(palm, "Gunmetal", segs=20, n=3.0)
        b.plate(palm, 30, 150, th=0.01, mat="Cobalt", n=3.0, grow=1.12, segs=8)
        b.cyl(0.031, 0.031, 0.01, (0, -0.028, -0.06), "Trim", rot=(math.radians(90), 0, 0), segs=16)
        b.cyl(0.022, 0.022, 0.012, (0, -0.031, -0.06), "Glow", rot=(math.radians(90), 0, 0), segs=16)
        for i, fx in enumerate((-0.031, -0.011, 0.009, 0.029)):
            ln = 0.04 if i in (1, 2) else 0.034
            b.box((0.017, 0.022, ln), (s * fx, 0.0, -0.1 - ln / 2), "Dark")
            b.box((0.016, 0.02, ln * 0.85), (s * fx, -0.008, -0.1 - ln - ln * 0.4), "Gunmetal",
                  rot=(math.radians(-18), 0, 0))
        b.box((0.02, 0.022, 0.05), (-s * 0.05, -0.008, -0.055), "Gunmetal", rot=(0, math.radians(s * 28), 0))
        hand = b.build(f"Hand_{side}", fore, location=(0, 0, -0.29), bevel=BV * 0.5)
        empty(f"FX_Palm_{side}", hand, (0, -0.04, -0.06), (math.radians(-90), 0, 0))

    # ---- Gambe -----------------------------------------------------------------
    for s, side in ((1, "R"), (-1, "L")):
        out = 0 if s > 0 else 180
        b = Builder(M)
        b.loft([(0.02, 0.08, 0.08), (-0.2, 0.075, 0.08), (-0.42, 0.055, 0.06)], "Dark", segs=20, n=2.2)
        thigh_s = [(-0.03, 0.088, 0.092, 0.005), (-0.12, 0.094, 0.1, 0.01), (-0.24, 0.082, 0.09, 0.008),
                   (-0.34, 0.066, 0.074, 0.005)]
        b.loft(thigh_s, "Cobalt", segs=28, n=2.4)
        b.plate([(-0.07, 0.093, 0.099, 0.01), (-0.2, 0.086, 0.094, 0.009), (-0.31, 0.071, 0.079, 0.006)],
                58, 122, th=0.013, mat="Gunmetal", n=2.4, grow=1.035, segs=10)
        glow_line(b, [(-0.06, 0.091, 0.097, 0.008), (-0.3, 0.072, 0.08, 0.006)], out, half=4, grow=1.03)
        thigh = b.build(f"Thigh_{side}", pelvis, location=(s * 0.12, 0, -0.08), bevel=BV)

        b = Builder(M)
        b.sphere(0.058, (0, 0, 0), "Dark")
        b.plate([(0.065, 0.06, 0.068, 0.012), (0.0, 0.07, 0.08, 0.018), (-0.065, 0.062, 0.072, 0.012)],
                42, 138, th=0.016, mat="Trim", n=2.4, segs=10)
        shin_s = [(-0.05, 0.062, 0.068), (-0.13, 0.068, 0.078, -0.008), (-0.24, 0.058, 0.066, -0.004),
                  (-0.36, 0.046, 0.052)]
        b.loft(shin_s, "Cobalt", segs=28, n=2.4)
        b.plate([(-0.08, 0.065, 0.074, -0.006), (-0.2, 0.062, 0.07, -0.005), (-0.33, 0.049, 0.055)],
                62, 118, th=0.012, mat="Gunmetal", n=2.4, grow=1.04, segs=8)
        glow_line(b, [(-0.1, 0.068, 0.076, -0.007), (-0.3, 0.052, 0.058, -0.002)], out, half=4, grow=1.03)
        b.loft([(-0.35, 0.052, 0.057), (-0.385, 0.047, 0.051)], "Trim", segs=24, n=2.4)
        shin = b.build(f"Shin_{side}", thigh, location=(0, 0, -0.43), bevel=BV)

        b = Builder(M)
        b.sphere(0.048, (0, 0, 0), "Dark", segs=(14, 7))
        b.loft([(0.02, 0.05, 0.055), (-0.04, 0.056, 0.064, 0.01), (-0.075, 0.058, 0.08, 0.03)],
               "Cobalt", segs=24, n=2.6)
        foot = [(-0.07, 0.052, 0.042), (0.0, 0.058, 0.046), (0.08, 0.056, 0.038), (0.15, 0.045, 0.028),
                (0.18, 0.028, 0.018)]
        b.loft(foot, "Cobalt", segs=24, n=2.8, loc=(0, 0, -0.07), rot=(math.radians(-90), 0, 0))
        b.plate(foot[1:], 60, 120, th=0.01, mat="Gunmetal", n=2.8, grow=1.06, segs=8,
                loc=(0, 0, -0.07), rot=(math.radians(-90), 0, 0))
        b.box((0.104, 0.235, 0.014), (0, 0.05, -0.106), "Dark", taper_top=(1.0, 1.0), taper_bot=(0.92, 0.96))
        b.cyl(0.042, 0.042, 0.012, (0, -0.02, -0.11), "Trim", segs=20)
        b.cyl(0.03, 0.03, 0.014, (0, -0.02, -0.113), "Glow", segs=20)
        boot = b.build(f"Boot_{side}", shin, location=(0, 0, -0.40), bevel=BV)
        empty(f"FX_Boot_{side}", boot, (0, -0.02, -0.12))

    export_glb(os.path.join(OUT_DIR, "fulgor.glb"), texcoords=False)
    if PREVIEW_DIR:
        preview("fulgor", target=(0, 0, 0.0), dist=4.2, height=0.6, size=(700, 900))


# ---------------------------------------------------------------------------
# Drone nemico
# ---------------------------------------------------------------------------

def build_drone():
    reset_scene()
    M = {
        "Hull": make_material("Hull", (0.09, 0.09, 0.10), 0.9, 0.35),
        "Plate": make_material("Plate", (0.55, 0.12, 0.05), 0.6, 0.4),
        "Dark": make_material("Dark", (0.02, 0.02, 0.02), 0.5, 0.6),
        "Eye": make_material("Eye", (0.1, 0.02, 0.0), 0.0, 0.3,
                             emission=(1.0, 0.32, 0.05), strength=8.0),
        "Blade": make_material("Blade", (0.3, 0.3, 0.32), 0.8, 0.3),
    }
    root = empty("Drone")
    b = Builder(M)
    b.ico(0.6, (0, 0, 0), "Hull", subdiv=2, scale=(1.0, 1.15, 0.55), smooth=True)
    b.box((0.7, 0.9, 0.12), (0, 0, 0.30), "Plate", taper_top=(0.7, 0.7))
    b.box((0.5, 0.35, 0.2), (0, 0.45, 0.0), "Hull", taper_top=(0.8, 0.8))
    b.sphere(0.16, (0, 0.62, 0.0), "Eye", scale=(1, 0.6, 1))
    b.torus(0.19, 0.03, (0, 0.6, 0), "Dark", rot=(math.radians(90), 0, 0), segs=(20, 6))
    hubs = []
    for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        hx, hy = sx * 0.95, sy * 0.85
        hubs.append((hx, hy))
        ang = math.atan2(hy, hx)
        L = math.hypot(hx, hy)
        b.box((L, 0.12, 0.08), (hx / 2, hy / 2, 0.05), "Hull", rot=(0, 0, ang))
        b.cyl(0.09, 0.09, 0.14, (hx, hy, 0.06), "Dark", segs=12)
        b.torus(0.42, 0.035, (hx, hy, 0.1), "Plate", segs=(28, 6))
        b.sphere(0.04, (hx, hy, -0.1), "Eye")
    for s in (-1, 1):
        b.cyl(0.04, 0.04, 0.5, (s * 0.22, 0.35, -0.25), "Dark", rot=(math.radians(90), 0, 0), segs=8)
        b.box((0.12, 0.25, 0.12), (s * 0.22, 0.15, -0.25), "Hull")
    body = b.build("DroneBody", root, bevel=0.015)
    for s, side in ((-1, "L"), (1, "R")):
        empty(f"FX_Gun_{side}", root, (s * 0.22, 0.62, -0.25))
    for i, (hx, hy) in enumerate(hubs):
        b = Builder(M)
        for k in range(2):
            b.box((0.78, 0.07, 0.012), (0, 0, 0), "Blade", rot=(math.radians(8), 0, k * math.pi / 2))
        b.cyl(0.05, 0.03, 0.05, (0, 0, 0.02), "Hull", segs=8)
        b.build(f"Rotor_{i}", root, location=(hx, hy, 0.15))
    export_glb(os.path.join(OUT_DIR, "drone.glb"))
    if PREVIEW_DIR:
        preview("drone", target=(0, 0, 0), dist=4.0, height=1.6, size=(800, 600))


# ---------------------------------------------------------------------------
# Kit città: texture delle facciate generate proceduralmente
# ---------------------------------------------------------------------------

def facade_textures(size=512, cells=8):
    """Finestre 8x8: colore (vetro/telaio) + emissione (finestre illuminate)."""
    cs = size // cells
    col = np.zeros((size, size, 4), np.float32)
    emi = np.zeros((size, size, 4), np.float32)
    col[..., 3] = 1.0
    emi[..., 3] = 1.0
    frame = np.array([0.42, 0.44, 0.47])
    col[..., :3] = frame
    yy = np.linspace(0, 1, cs - 10)[:, None]
    for cy in range(cells):
        for cx in range(cells):
            x0, y0 = cx * cs + 4, cy * cs + 8
            x1, y1 = (cx + 1) * cs - 4, (cy + 1) * cs - 2
            tint = 0.85 + 0.3 * RNG.random()
            glass = np.array([0.10, 0.17, 0.24]) * tint
            grad = (glass[None, :] * (0.75 + 0.5 * yy))  # riflesso verticale
            col[y0:y1, x0:x1, :3] = grad[:, None, :]
            # montante centrale
            mx = (x0 + x1) // 2
            col[y0:y1, mx - 1:mx + 1, :3] = frame * 0.8
            if RNG.random() < 0.28:
                warm = np.array([1.0, 0.78, 0.45]) * (0.55 + 0.45 * RNG.random())
                if RNG.random() < 0.25:
                    warm = np.array([0.75, 0.9, 1.0]) * (0.5 + 0.4 * RNG.random())
                lit_h = int((y1 - y0) * (0.55 + 0.45 * RNG.random()))
                emi[y0:y0 + lit_h, x0:x1, :3] = warm * 0.9
                col[y0:y0 + lit_h, x0:x1, :3] = col[y0:y0 + lit_h, x0:x1, :3] * 0.6 + warm * 0.35
    # fascia marcapiano scura
    for cy in range(cells):
        col[cy * cs:cy * cs + 5, :, :3] = frame * 0.55
    images = []
    for name, arr in (("facade_color", col), ("facade_emit", emi)):
        img = bpy.data.images.new(name, size, size, alpha=False)
        img.pixels.foreach_set(np.clip(arr, 0, 1).ravel())
        path = os.path.join(TEX_DIR, name + ".png")
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()
        images.append(img)
    return images


def city_materials():
    col, emi = facade_textures()
    return {
        "Glass": make_material("Glass", (1.0, 1.0, 1.0), 0.55, 0.14, base_tex=col,
                               emit_tex=emi, strength=1.0),
        "Residential": make_material("Residential", (0.95, 0.80, 0.66), 0.0, 0.65,
                                     base_tex=col, emit_tex=emi, strength=1.0),
        "Concrete": make_material("Concrete", (0.56, 0.56, 0.54), 0.0, 0.85),
        "Roof": make_material("Roof", (0.22, 0.23, 0.24), 0.1, 0.9),
        "DarkMetal": make_material("DarkMetal", (0.10, 0.11, 0.13), 0.85, 0.35),
        "Accent": make_material("Accent", (0.02, 0.05, 0.06), 0.0, 0.4,
                                emission=(0.3, 0.9, 1.0), strength=4.0),
        "AirLight": make_material("AirLight", (0.1, 0.0, 0.0), 0.0, 0.4,
                                  emission=(1.0, 0.1, 0.05), strength=8.0),
        "Pad": make_material("Pad", (0.14, 0.15, 0.17), 0.25, 0.7),
        "Foliage": make_material("Foliage", (0.12, 0.30, 0.10), 0.0, 0.9),
        "Bark": make_material("Bark", (0.28, 0.18, 0.11), 0.0, 0.9),
        "OldFacade": make_material("OldFacade", (0.93, 0.70, 0.48), 0.0, 0.75,
                                   base_tex=col, emit_tex=emi, strength=1.0),
        "Tile": make_material("Tile", (0.50, 0.20, 0.11), 0.0, 0.8),
        "Paint": make_material("Paint", (0.85, 0.52, 0.06), 0.35, 0.45),
        "ContA": make_material("ContA", (0.45, 0.12, 0.08), 0.3, 0.6),
        "ContB": make_material("ContB", (0.06, 0.20, 0.42), 0.3, 0.6),
        "ContC": make_material("ContC", (0.10, 0.38, 0.34), 0.3, 0.6),
        "Lamp": make_material("Lamp", (0.3, 0.25, 0.2), 0.0, 0.4,
                              emission=(1.0, 0.72, 0.38), strength=6.0),
    }


FAC = ("box", FACADE_U, FACADE_V)


class Variant:
    """Un edificio: radice (Empty) + mesh unica + collisori COL_*."""

    def __init__(self, name, M, x):
        self.name = name
        self.root = empty(name, location=(x, 0, 0))
        self.b = Builder(M)
        self.cols = []

    def col(self, size, center):
        self.cols.append((size, center))

    def finish(self):
        self.b.build(self.name + "_Mesh", self.root)
        for i, (size, c) in enumerate(self.cols):
            empty(f"COL_{self.name}_{i}", self.root, c,
                  scale=(size[0] / 2, size[1] / 2, size[2] / 2), kind="CUBE")


def roof_stuff(v, w, d, z, antenna=False):
    b = v.b
    b.box((w * 0.35, d * 0.3, 3.0), (w * 0.12, -d * 0.1, z + 1.5), "DarkMetal", smooth=False)
    b.box((w * 0.2, d * 0.2, 2.0), (-w * 0.2, d * 0.18, z + 1.0), "Roof", smooth=False)
    if antenna:
        b.cyl(0.4, 0.15, 18, (0, 0, z + 3 + 9), "DarkMetal", segs=8, smooth=False)
        b.sphere(0.5, (0, 0, z + 3 + 18.3), "AirLight", segs=(8, 4))


def glass_tower(name, M, x, w, d, floors, setbacks=(), antenna=False, mat="Glass"):
    v = Variant(name, M, x)
    b = v.b
    ph = 7.2
    b.box((w + 6, d + 6, ph), (0, 0, ph / 2), mat, smooth=False, uv=FAC)
    b.box((w + 6.6, d + 6.6, 0.8), (0, 0, ph + 0.4), "Concrete", smooth=False)
    v.col((w + 6.6, d + 6.6, ph + 0.8), (0, 0, (ph + 0.8) / 2))
    H = floors * 3.6
    n = len(setbacks) + 1
    seg_h = H / n
    z = ph + 0.8
    cw, cd = w, d
    for i in range(n):
        if i > 0:
            cw, cd = w * setbacks[i - 1], d * setbacks[i - 1]
        hh = round(seg_h / 3.6) * 3.6
        b.box((cw, cd, hh), (0, 0, z + hh / 2), mat, smooth=False, uv=FAC)
        v.col((cw, cd, hh), (0, 0, z + hh / 2))
        z += hh
        b.box((cw + 1.2, cd + 1.2, 0.8), (0, 0, z + 0.4), "Concrete", smooth=False)
        z += 0.8
    roof_stuff(v, cw, cd, z, antenna)
    v.col((cw * 0.5, cd * 0.5, 3.0), (0, 0, z + 1.5))
    v.finish()


def round_tower(name, M, x, R, floors):
    v = Variant(name, M, x)
    b = v.b
    H = floors * 3.6
    b.cyl(R + 4, R + 4, 6.0, (0, 0, 3.0), "Concrete", segs=24, smooth=False)
    v.col((2 * R + 8, 2 * R + 8, 6), (0, 0, 3))
    z = 6.0
    step = 8 * 3.6
    while z < H:
        hh = min(step, H - z + 6)
        b.cyl(R, R, hh, (0, 0, z + hh / 2), "Glass", segs=24, uv=("cyl", R, FACADE_U, FACADE_V))
        z += hh
        b.cyl(R + 0.7, R + 0.7, 0.9, (0, 0, z + 0.45), "Concrete", segs=24)
        z += 0.9
    v.col((2 * R, 2 * R, z - 6), (0, 0, 6 + (z - 6) / 2))
    b.cyl(R * 0.85, R * 0.25, 10, (0, 0, z + 5), "DarkMetal", segs=24)
    b.torus(R * 0.8, 0.3, (0, 0, z + 1.0), "Accent", segs=(32, 6))
    b.cyl(0.3, 0.12, 12, (0, 0, z + 16), "DarkMetal", segs=6, smooth=False)
    b.sphere(0.45, (0, 0, z + 22.3), "AirLight", segs=(8, 4))
    v.col((R * 1.4, R * 1.4, 10), (0, 0, z + 5))
    v.finish()


def twist_tower(name, M, x, w, slabs):
    v = Variant(name, M, x)
    b = v.b
    b.box((w + 10, w + 10, 6), (0, 0, 3), "Concrete", smooth=False)
    v.col((w + 10, w + 10, 6), (0, 0, 3))
    z = 6.0
    for i in range(slabs):
        a = math.radians(i * 3.5)
        b.box((w, w, 7.2), (0, 0, z + 3.6), "Glass", rot=(0, 0, a), smooth=False, uv=FAC)
        b.box((w + 1.0, w + 1.0, 0.6), (0, 0, z + 7.5), "Concrete", rot=(0, 0, a), smooth=False)
        ext = w * (abs(math.cos(a)) + abs(math.sin(a)))
        v.col((ext, ext, 7.8), (0, 0, z + 3.9))
        z += 7.8
    roof_stuff(v, w * 0.8, w * 0.8, z, antenna=True)
    v.finish()


def residential(name, M, x, w, d, floors, garden=False):
    v = Variant(name, M, x)
    b = v.b
    H = floors * 3.6
    b.box((w, d, H), (0, 0, H / 2), "Residential", smooth=False, uv=FAC)
    b.box((w + 0.8, d + 0.8, 0.7), (0, 0, H + 0.35), "Concrete", smooth=False)
    # balconi
    for f in range(1, floors):
        b.box((w * 0.8, 1.2, 0.25), (0, d / 2 + 0.6, f * 3.6), "Concrete", smooth=False)
        b.box((w * 0.8, 1.2, 0.25), (0, -d / 2 - 0.6, f * 3.6), "Concrete", smooth=False)
    v.col((w + 2.4, d + 2.4, H + 0.7), (0, 0, (H + 0.7) / 2))
    if garden:
        b.box((w * 0.7, d * 0.7, 0.8), (0, 0, H + 1.1), "Foliage", smooth=False)
        for i in range(5):
            px, py = (RNG.random() - 0.5) * w * 0.6, (RNG.random() - 0.5) * d * 0.6
            b.ico(1.4 + RNG.random(), (px, py, H + 2.6), "Foliage")
    else:
        roof_stuff(v, w, d, H + 0.7)
    v.finish()


def hq_tower(M, x):
    v = Variant("HQ", M, x)
    b = v.b
    b.box((60, 60, 12), (0, 0, 6), "Glass", smooth=False, uv=FAC)
    b.box((61, 61, 1.2), (0, 0, 12.6), "Concrete", smooth=False)
    v.col((61, 61, 13.2), (0, 0, 6.6))
    z0, H, W = 13.2, 150.0, 28.0
    b.box((W, W, H), (0, 0, z0 + H / 2), "Glass", smooth=False, uv=FAC)
    v.col((W, W, H), (0, 0, z0 + H / 2))
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((0.9, 0.9, H), (sx * W / 2, sy * W / 2, z0 + H / 2), "Accent", smooth=False)
    for k in range(1, 6):
        b.box((W + 1.0, W + 1.0, 0.7), (0, 0, z0 + k * 25), "DarkMetal", smooth=False)
    # piattaforma di atterraggio
    pz = 140.0
    py = W / 2 + 11
    b.cyl(13, 13, 1.2, (0, py, pz), "Pad", segs=36, smooth=False)
    b.torus(12.4, 0.28, (0, py, pz + 0.62), "Accent", segs=(48, 6))
    for i in range(6):
        a0 = i * math.pi / 3
        a1 = a0 + math.pi / 3
        p0 = Vector((math.cos(a0) * 6, math.sin(a0) * 6, 0))
        p1 = Vector((math.cos(a1) * 6, math.sin(a1) * 6, 0))
        mid = (p0 + p1) / 2
        b.box(((p1 - p0).length, 0.35, 0.08), (mid.x, py + mid.y, pz + 0.62), "Accent",
              rot=(0, 0, math.atan2(p1.y - p0.y, p1.x - p0.x)), smooth=False)
    for s in (-1, 1):
        b.box((1.2, 16, 1.2), (s * 6, py - 6, pz - 6), "DarkMetal",
              rot=(math.radians(-38), 0, 0), smooth=False)
    v.col((26, 26, 1.2), (0, py, pz))
    # corona e guglia
    zt = z0 + H
    b.box((W - 2, W - 2, 8), (0, 0, zt + 4), "DarkMetal", smooth=False, taper_top=(0.7, 0.7))
    b.box((W * 0.72, W * 0.72, 0.5), (0, 0, zt + 8.3), "Accent", smooth=False)
    b.cyl(3.0, 0.3, 34, (0, 0, zt + 8 + 17), "DarkMetal", segs=6, smooth=False)
    b.torus(2.4, 0.18, (0, 0, zt + 16), "Accent", segs=(24, 6))
    b.sphere(0.6, (0, 0, zt + 42.5), "AirLight", segs=(8, 4))
    v.col((W, W, 8), (0, 0, zt + 4))
    v.col((6, 6, 34), (0, 0, zt + 25))
    v.finish()
    empty("SPAWN", v.root, (0, py, pz + 1.7))


def tree(M, x):
    v = Variant("Tree", M, x)
    b = v.b
    b.cyl(0.32, 0.22, 3.2, (0, 0, 1.6), "Bark", segs=6, smooth=False)
    b.ico(2.3, (0, 0, 4.4), "Foliage", subdiv=1, scale=(1, 1, 0.85))
    b.ico(1.7, (0.5, 0.3, 6.0), "Foliage", subdiv=1, scale=(1, 1, 0.9))
    v.finish()


def old_house(name, M, x, w, d, floors):
    """Palazzo della città vecchia: facciata ocra e tetto a falde in coppi."""
    v = Variant(name, M, x)
    b = v.b
    H = floors * 3.6
    b.box((w, d, H), (0, 0, H / 2), "OldFacade", smooth=False, uv=FAC)
    b.box((w + 0.6, d + 0.6, 0.5), (0, 0, H + 0.25), "Concrete", smooth=False)
    # tetto a due falde: prisma triangolare
    rh = min(w, d) * 0.32
    bm = b.bm
    before = set(bm.faces)
    hw, hd = w / 2 + 0.6, d / 2 + 0.6
    z0 = H + 0.5
    vs = [bm.verts.new(c) for c in ((-hw, -hd, z0), (hw, -hd, z0), (hw, hd, z0), (-hw, hd, z0),
                                     (-hw, 0, z0 + rh), (hw, 0, z0 + rh))]
    for f in ((0, 1, 5, 4), (2, 3, 4, 5), (0, 4, 3), (1, 2, 5), (0, 3, 2, 1)):
        bm.faces.new([vs[i] for i in f])
    b._finish(before, "Tile", False, None)
    b.box((1.4, 1.4, rh + 1.5), (w * 0.25, d * 0.2, z0 + rh * 0.5 + 0.6), "Concrete", smooth=False)
    v.col((w + 1.2, d + 1.2, H + 0.5 + rh * 0.6), (0, 0, (H + 0.5 + rh * 0.6) / 2))
    v.finish()


def warehouse(M, x):
    v = Variant("Bldg_Warehouse", M, x)
    b = v.b
    w, d, h = 48, 26, 9.0
    b.box((w, d, h), (0, 0, h / 2), "Concrete", smooth=False)
    # tetto a botte
    for i in range(8):
        a0, a1 = math.pi * i / 8, math.pi * (i + 1) / 8
        y0, y1 = -math.cos(a0) * d / 2, -math.cos(a1) * d / 2
        z0, z1 = math.sin(a0) * 4.5, math.sin(a1) * 4.5
        cy, cz = (y0 + y1) / 2, h + (z0 + z1) / 2
        ln = math.hypot(y1 - y0, z1 - z0)
        b.box((w + 0.8, ln + 0.05, 0.35), (0, cy, cz), "Roof", rot=(math.atan2(z1 - z0, y1 - y0), 0, 0), smooth=False)
    for k in range(4):
        b.box((7, 0.3, 6), (-w * 0.36 + k * w * 0.24, d / 2 + 0.1, 3), "DarkMetal", smooth=False)
        b.box((7, 0.3, 6), (-w * 0.36 + k * w * 0.24, -d / 2 - 0.1, 3), "DarkMetal", smooth=False)
    b.box((w, 0.5, 0.6), (0, d / 2 + 0.2, 7.6), "Paint", smooth=False)
    v.col((w, d, h + 3.5), (0, 0, (h + 3.5) / 2))
    v.finish()


def crane(M, x):
    v = Variant("Crane", M, x)
    b = v.b
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box((1.4, 1.4, 34), (sx * 7, sy * 5, 17), "Paint", smooth=False)
        b.box((1.2, 11, 1.2), (sx * 7, 0, 12), "Paint", smooth=False)
    for sy in (-1, 1):
        b.box((15.4, 1.2, 1.2), (0, sy * 5, 30), "Paint", smooth=False)
    b.box((3.2, 62, 2.6), (0, 8, 35.5), "Paint", smooth=False)
    b.box((4.6, 6, 4.2), (0, -6, 39), "DarkMetal", smooth=False)
    b.box((2.4, 3, 2.2), (0, 26, 33.2), "DarkMetal", smooth=False)
    b.cyl(0.12, 0.12, 20, (0, 26, 22), "DarkMetal", segs=4, smooth=False)
    b.sphere(0.5, (0, 38, 37.3), "AirLight", segs=(8, 4))
    b.sphere(0.5, (0, -22, 37.3), "AirLight", segs=(8, 4))
    for sx in (-1, 1):
        for sy in (-1, 1):
            v.col((1.6, 1.6, 34), (sx * 7, sy * 5, 17))
    v.col((3.4, 62, 3), (0, 8, 35.5))
    v.finish()


def containers(M, x):
    v = Variant("Containers", M, x)
    b = v.b
    mats = ("ContA", "ContB", "ContC", "ContB", "ContA", "ContC", "ContC", "ContA")
    k = 0
    for row in range(3):
        for lvl in range(2 if row != 1 else 3):
            b.box((12.2, 2.44, 2.59), (0, (row - 1) * 2.6, 1.3 + lvl * 2.62), mats[k % len(mats)], smooth=False)
            for e in (-1, 1):
                b.box((0.1, 2.5, 2.4), (e * 6.12, (row - 1) * 2.6, 1.3 + lvl * 2.62), "DarkMetal", smooth=False)
            k += 1
    v.col((12.4, 7.9, 5.3), (0, 0, 2.65))
    v.col((12.4, 2.6, 7.9), (0, 0, 3.95))
    v.finish()


def street_lamp(M, x):
    v = Variant("Lamp", M, x)
    b = v.b
    b.cyl(0.14, 0.1, 7.5, (0, 0, 3.75), "DarkMetal", segs=6, smooth=False)
    b.box((0.16, 2.0, 0.16), (0, 0.9, 7.45), "DarkMetal", smooth=False)
    b.box((0.5, 0.9, 0.22), (0, 1.75, 7.3), "Lamp", smooth=False)
    v.finish()


def build_city_kit():
    reset_scene()
    M = city_materials()
    x = 0
    glass_tower("Bldg_GlassA", M, x, 30, 30, 12); x += 80
    glass_tower("Bldg_GlassB", M, x, 34, 28, 24, (0.8,)); x += 80
    glass_tower("Bldg_GlassC", M, x, 32, 32, 38, (0.82, 0.66), antenna=True); x += 80
    round_tower("Bldg_RoundA", M, x, 15, 22); x += 80
    round_tower("Bldg_RoundB", M, x, 13, 34); x += 80
    twist_tower("Bldg_TwistA", M, x, 24, 20); x += 80
    residential("Bldg_BlockA", M, x, 44, 24, 5); x += 80
    residential("Bldg_BlockB", M, x, 30, 30, 8, garden=True); x += 80
    glass_tower("Bldg_OfficeA", M, x, 40, 24, 9, mat="Residential"); x += 90
    hq_tower(M, x); x += 90
    tree(M, x); x += 30
    old_house("Bldg_OldA", M, x, 16, 13, 4); x += 30
    old_house("Bldg_OldB", M, x, 12, 18, 3); x += 30
    old_house("Bldg_OldC", M, x, 22, 14, 5); x += 40
    warehouse(M, x); x += 70
    crane(M, x); x += 60
    containers(M, x); x += 30
    street_lamp(M, x)
    export_glb(os.path.join(OUT_DIR, "city_kit.glb"))
    if PREVIEW_DIR:
        preview("city_kit", target=(380, 0, 50), dist=520, height=180, size=(1400, 700),
                lens=40, angle=-1.1)


# ---------------------------------------------------------------------------
# Oggetti: nucleo energetico e anello da corsa
# ---------------------------------------------------------------------------

def build_props():
    reset_scene()
    M = {
        "CoreGlow": make_material("CoreGlow", (0.05, 0.2, 0.25), 0.0, 0.2,
                                  emission=(0.3, 1.0, 0.95), strength=5.0),
        "Trim": make_material("Trim", (0.72, 0.74, 0.78), 1.0, 0.22),
        "RingFrame": make_material("RingFrame", (0.12, 0.12, 0.14), 0.9, 0.3),
        "RingGlow": make_material("RingGlow", (0.2, 0.1, 0.0), 0.0, 0.3,
                                  emission=(1.0, 0.62, 0.1), strength=5.0),
    }
    core = empty("Core", location=(0, 0, 0))
    b = Builder(M)
    b.cyl(0.0, 0.45, 0.7, (0, 0, 0.35), "CoreGlow", segs=6, smooth=False)
    b.cyl(0.45, 0.0, 0.7, (0, 0, -0.35), "CoreGlow", segs=6, smooth=False)
    b.build("CoreCrystal", core)
    b = Builder(M)
    b.torus(0.85, 0.05, (0, 0, 0), "Trim", segs=(32, 6))
    b.torus(1.05, 0.03, (0, 0, 0), "Trim", rot=(math.radians(70), 0, 0), segs=(32, 6))
    b.build("CoreRing", core)

    ring = empty("Ring", location=(6, 0, 0))
    b = Builder(M)
    b.torus(7.0, 0.45, (0, 0, 0), "RingFrame", rot=(math.radians(90), 0, 0), segs=(48, 10))
    b.torus(6.45, 0.14, (0, 0, 0), "RingGlow", rot=(math.radians(90), 0, 0), segs=(48, 6))
    for i in range(8):
        a = i * math.pi / 4
        b.box((0.6, 1.4, 1.2), (math.cos(a) * 7.0, 0, math.sin(a) * 7.0), "RingGlow",
              rot=(0, -a, 0), smooth=False)
    b.build("RingMesh", ring)
    export_glb(os.path.join(OUT_DIR, "props.glb"))


# ---------------------------------------------------------------------------
# Anteprima Cycles (opzionale)
# ---------------------------------------------------------------------------

def preview(name, target, dist, height, size=(800, 800), lens=50, angle=-0.6):
    scene = bpy.context.scene
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = lens
    cam_data.clip_end = 5000
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    t = Vector(target)
    cam.location = t + Vector((math.sin(angle) * dist, math.cos(angle) * dist, height))
    direction = t - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    sun_data = bpy.data.lights.new("Sun", "SUN")
    sun_data.energy = 4.0
    sun_data.color = (1.0, 0.9, 0.78)
    sun = bpy.data.objects.new("Sun", sun_data)
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(-35))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new("World")
    scene.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.35, 0.45, 0.6, 1)
        bg.inputs["Strength"].default_value = 0.8
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.filepath = os.path.join(PREVIEW_DIR, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print(f"  preview: {scene.render.filepath}")


if __name__ == "__main__":
    ONLY = _arg("--only")  # es. --only suit,city
    jobs = {"suit": build_suit, "drone": build_drone, "city": build_city_kit, "props": build_props}
    print("asset build ->", OUT_DIR)
    for key, job in jobs.items():
        if not ONLY or key in ONLY.split(","):
            job()
    print("done")
