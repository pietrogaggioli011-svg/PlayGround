"""Anteprima Cycles veloce di uno o più oggetti."""
import bpy, math
from mathutils import Vector
def render(path, center=(0,0,.95), dist=4.2, az=25, el=8, res=(700,900), samples=24, lens=60):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 3
    sc.render.resolution_x, sc.render.resolution_y = res; sc.view_settings.view_transform = "Standard"
    if not sc.world:
        sc.world = bpy.data.worlds.new("w"); sc.world.color = (.18,.19,.22)
        sc.world.use_nodes = True; sc.world.node_tree.nodes["Background"].inputs[0].default_value = (.35,.38,.45,1)
        for e, rot in ((3.5,(50,0,-40)),(1.6,(60,0,130))):
            l = bpy.data.lights.new("s","SUN"); l.energy = e; l.angle=.1
            o = bpy.data.objects.new("s",l); o.rotation_euler=[math.radians(a) for a in rot]; sc.collection.objects.link(o)
        c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(c); sc.camera = c
    c = sc.camera; c.data.lens = lens
    a, e = math.radians(az), math.radians(el); ctr = Vector(center)
    d = Vector((math.sin(a)*math.cos(e), -math.cos(a)*math.cos(e), math.sin(e)))
    c.location = ctr + d*dist; c.rotation_euler = (-d).to_track_quat("-Z","Y").to_euler()
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
