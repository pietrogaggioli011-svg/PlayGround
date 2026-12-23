"""Uso: python build_characters.py <nome|weapons> — genera .glb per Godot, .blend sorgente e metadati animazioni."""
import sys, os, json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bpy, mh, forge as F, characters as C, anim, clips, weapons as W
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),"..","..")); OUT=f"{ROOT}/cenere/assets/models"; SRC=f"{ROOT}/assets_blender"
os.makedirs(OUT,exist_ok=True); os.makedirs(SRC,exist_ok=True)
def export(path,sel=False,anims=False):
    kw=dict(filepath=path,export_format="GLB",use_selection=sel,export_yup=True,export_apply=False,export_attributes=False,export_vertex_color="ACTIVE",export_all_vertex_colors=False,export_animations=anims,export_skins=True,export_materials="EXPORT",export_tangents=False)
    if anims: kw.update(export_animation_mode="NLA_TRACKS",export_force_sampling=True,export_optimize_animation_size=True,export_def_bones=False,export_rest_position_armature=True)
    ok={p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}; bpy.ops.export_scene.gltf(**{k:v for k,v in kw.items() if k in ok})
if __name__=="__main__":
    n=sys.argv[1]; mh.reset(); bpy.context.scene.render.fps=anim.FPS
    if n=="weapons":
        for i,(k,f) in enumerate(W.ALL.items()):
            o=F.build(k,f(),F.mats,None,True,ao_dist=.06,ao_rays=24); bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); export(f"{OUT}/{k}.glb",True); o.location.x=i*.5
        bpy.ops.wm.save_as_mainfile(filepath=f"{SRC}/armi.blend",compress=True); sys.exit()
    arm,o=C.ALL[n](); rig=anim.Rig(arm); rig.wlen=clips.WLEN[n]; cl=clips.ALL[n](); anim.bake(rig,cl)
    json.dump({c.name:dict(len=c.L,loop=c.loop,**c.ev) for c in cl},open(f"{OUT}/{n}_anims.json","w"),indent=1)
    export(f"{OUT}/{n}.glb",False,True); bpy.ops.wm.save_as_mainfile(filepath=f"{SRC}/{n}.blend",compress=True); print("OK",n,len(o.data.vertices),[c.name for c in cl])
