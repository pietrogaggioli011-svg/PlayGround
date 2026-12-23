"""Corpo umano parametrico (mesh base MakeHuman/MPFB, CC0) + scheletro per Godot."""
import gzip, json, os, math
import numpy as np
import bpy
from mathutils import Vector, Matrix

MPFB = os.environ.get("MPFB_DATA", "/home/user/makehumancommunity/mpfb2/src/mpfb/data")
N_BODY = 13380
_cache = {}

def _base():
    if "b" in _cache: return _cache["b"]
    v, vt, faces, grp = [], [], [], None
    for line in open(f"{MPFB}/3dobjs/base.obj"):
        p = line.split()
        if not p: continue
        if p[0] == "v": v.append([float(x) for x in p[1:4]])
        elif p[0] == "vt": vt.append([float(x) for x in p[1:3]])
        elif p[0] == "g": grp = p[1]
        elif p[0] == "f":
            c = [x.split("/") for x in p[1:]]
            faces.append((grp, [int(x[0]) - 1 for x in c], [int(x[1]) - 1 for x in c]))
    _cache["b"] = (np.array(v), np.array(vt), faces)
    return _cache["b"]

def _target(name):
    d = {}
    with gzip.open(f"{MPFB}/targets/{name}.target.gz", "rt") as f:
        for l in f:
            p = l.split()
            if len(p) == 4 and p[0][0] != "#":
                d[int(p[0])] = [float(x) for x in p[1:]]
    return d

def coords(targets):
    v = _base()[0].copy()
    for n, w in targets.items():
        for i, o in _target(n).items(): v[i] += np.array(o) * w
    return v

class Human:
    """Coordinate Blender in metri: X = sinistra del personaggio, -Y = avanti, Z = su."""
    def __init__(self, targets, height=1.80):
        v0, self.vt, self.faces = _base()
        v = coords(targets)
        b = v[:N_BODY]
        s = height / (b[:, 1].max() - b[:, 1].min())
        v = (v - [0, b[:, 1].min(), 0]) * s
        self.v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
        self.groups = {}
        for g, f, t in self.faces: self.groups.setdefault(g, []).append((f, t))
        rig = json.load(open(f"{MPFB}/rigs/standard/rig.game_engine.json"))
        rig = rig.get("bones", rig)
        self.bones = {}
        def loc(e):
            if e["strategy"] == "CUBE" and e.get("cube_name"):
                idx = sorted({i for f, _ in self.groups[e["cube_name"]] for i in f}); return self.v[idx].mean(0)
            if e["strategy"] == "VERTEX": return self.v[e["vertex_index"]]
            if e["strategy"] == "MEAN": return self.v[e["vertex_indices"]].mean(0)
            raise ValueError(e)
        for n, b in rig.items():
            self.bones[n] = dict(head=loc(b["head"]), tail=loc(b["tail"]), parent=b["parent"] or None, roll=b["roll"])
        w = json.load(open(f"{MPFB}/rigs/standard/weights.game_engine.json"))["weights"]
        self.w = {k: x for k, x in w.items() if k in self.bones}

    def J(self, n): return Vector(self.bones[n]["head"])
    def T(self, n): return Vector(self.bones[n]["tail"])

    def body_mesh(self, name="body", groups=("body",), keep=None, offset=0.0, smooth=0):
        fs, uv = [], []
        for g in groups:
            for f, t in self.groups[g]:
                if keep is None or all(keep(self.v[i]) for i in f): fs.append(f); uv.append(t)
        used = sorted({i for f in fs for i in f}); mp = {i: k for k, i in enumerate(used)}
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(self.v[i]) for i in used], [], [[mp[i] for i in f] for f in fs])
        ul = me.uv_layers.new(name="UVMap")
        k = 0
        for t in uv:
            for i in t: ul.data[k].uv = self.vt[i]; k += 1
        me.validate(); me.update()
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        if smooth:
            co = np.array([x.co for x in me.vertices]); nb = [[] for _ in used]
            for e in me.edges: a, b = e.vertices; nb[a].append(b); nb[b].append(a)
            for _ in range(smooth): co = np.array([co[i] * .5 + co[n].mean(0) * .5 if n else co[i] for i, n in enumerate(nb)])
            me.vertices.foreach_set("co", co.ravel()); me.update()
        if offset:
            no = np.array([x.normal for x in me.vertices]); co = np.array([x.co for x in me.vertices])
            me.vertices.foreach_set("co", (co + no * offset).ravel()); me.update()
        for bn, lst in self.w.items():
            vg = None
            for i, x in lst:
                if i in mp and x > 0.01:
                    vg = vg or o.vertex_groups.new(name=bn)
                    vg.add([mp[i]], x, "REPLACE")
        for p in me.polygons: p.use_smooth = True
        return o

    def armature(self, name="Armature", extra=()):
        ad = bpy.data.armatures.new(name); ao = bpy.data.objects.new(name, ad)
        bpy.context.scene.collection.objects.link(ao)
        bpy.context.view_layer.objects.active = ao
        bpy.ops.object.mode_set(mode="EDIT")
        for n, b in self.bones.items():
            e = ad.edit_bones.new(n); e.head = b["head"]; e.tail = b["tail"]; e.roll = b["roll"]
            if (e.tail - e.head).length < 1e-3: e.tail = e.head + Vector((0, 0, .05))
        for n, b in self.bones.items():
            if b["parent"]: ad.edit_bones[n].parent = ad.edit_bones[b["parent"]]
        for n, par, h, t, zref in extra:
            e = ad.edit_bones.new(n); e.head = h; e.tail = t; e.parent = ad.edit_bones[par]
            if zref is not None: e.align_roll(Vector(zref))
        bpy.ops.object.mode_set(mode="OBJECT")
        return ao

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

MUSC = {"macrodetails/caucasian-male-young": 1, "macrodetails/universal-male-young-maxmuscle-averageweight": .75,
        "macrodetails/universal-male-young-averagemuscle-averageweight": .25}
HOLLOW = {"macrodetails/caucasian-male-old": 1, "macrodetails/universal-male-old-minmuscle-minweight": .8,
          "macrodetails/universal-male-old-averagemuscle-minweight": .2,
          "cheek/l-cheek-volume-decr": 1, "cheek/r-cheek-volume-decr": 1, "cheek/l-cheek-bones-incr": .8, "cheek/r-cheek-bones-incr": .8,
          "head/head-fat-decr": 1, "head/head-age-incr": 1}
