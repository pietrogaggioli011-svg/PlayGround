"""Scrive i materiali .tres del progetto Godot."""
import os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","cenere","materials"); T="res://assets/textures/"
SH=os.path.join(R,"..","shaders")
STATIC={"stone_wall","stone_trim","stone_floor","rock","ash","coal","wax","bark","bone","iron","iron_hot","cloth_banner"}
for n in("surface","cloth"):  # varianti senza variabili d'istanza per gli elementi fissi del mondo
    open(f"{SH}/{n}_static.gdshader","w").write(open(f"{SH}/{n}.gdshader").read().replace("instance uniform float","const float"))
def w(name,shader,tex,par):
    if name in STATIC: shader+="_static"
    ext=[f'[ext_resource type="Shader" path="res://shaders/{shader}.gdshader" id="s"]']; body=['shader = ExtResource("s")']
    for i,(k,p) in enumerate({**tex,"fx_noise":"fx_noise.png"}.items()): 
        if shader in("glass","far","grass") and k=="fx_noise": continue
        ext.append(f'[ext_resource type="Texture2D" path="{T}{p}" id="t{i}"]'); body.append(f'shader_parameter/{k} = ExtResource("t{i}")')
    for k,v in par.items(): body.append(f"shader_parameter/{k} = "+(f"Color({v[0]}, {v[1]}, {v[2]}, 1)" if isinstance(v,tuple) else str(v)))
    open(f"{R}/{name}.tres","w").write(f'[gd_resource type="ShaderMaterial" load_steps={len(ext)+1} format=3]\n\n'+"\n".join(ext)+"\n\n[resource]\nrender_priority = 0\n"+"\n".join(body)+"\n")
def s(name,t,shader="surface",**p): w(name,shader,dict(tex_a=f"{t}_a.webp",tex_n=f"{t}_n.webp",tex_orm=f"{t}_orm.webp"),p)
s("steel","metal",uv_scale=2.2,tint=(.74,.75,.78),wear_color=(.90,.89,.86),wear_amt=.75,dirt=.75,rough_mul=.95,normal_depth=1.3)
s("steel_dark","metal",uv_scale=2.0,tint=(.42,.43,.47),wear_color=(.62,.62,.62),wear_amt=.8,dirt=.7,rough_mul=1.1,normal_depth=1.4)
s("steel_king","metal",uv_scale=2.0,tint=(.27,.245,.24),wear_color=(.52,.44,.36),wear_amt=.85,dirt=.8,rough_mul=1.15,normal_depth=1.6,ember_base=.05)
s("king_blade","rust",uv_scale=1.6,tint=(.34,.31,.30),wear_color=(.85,.62,.45),wear_amt=.7,dirt=.2,normal_depth=1.4,ember_base=.35)
s("gold","metal",uv_scale=3.0,tint=(.83,.55,.22),wear_color=(1.,.80,.45),wear_amt=.55,dirt=.8,rough_mul=.95)
s("iron","rust",uv_scale=2.0,tint=(.55,.52,.50),wear_color=(.45,.43,.42),wear_amt=.4,dirt=.4)
s("iron_hot","rust",uv_scale=3.0,tint=(.6,.5,.45),ember_base=.8)
s("rust","rust",uv_scale=2.0,tint=(1.,.95,.9),wear_color=(.52,.50,.48),wear_amt=.6,dirt=.5)
s("mail","mail",uv_scale=3.2,tint=(.85,.85,.88),dirt=.6,normal_depth=1.5)
s("leather","leather",uv_scale=3.0,tint=(.95,.88,.82),wear_color=(.30,.21,.14),wear_amt=.5,dirt=.5)
s("skin","skin",uv_scale=2.4,tint=(.78,.72,.66),dirt=.8,specular_amt=.45,normal_depth=1.4)
s("bone","skin",uv_scale=4.,tint=(1.55,1.65,1.6),dirt=.8,normal_depth=.8)
s("fur","fur",uv_scale=2.6,tint=(1.,.95,.9),dirt=.5,normal_depth=2.)
s("wood","wood",uv_scale=.7,tint=(.85,.80,.78),wear_color=(.36,.28,.21),wear_amt=.6,dirt=.6,normal_depth=1.3)
s("bark","bark",uv_scale=.9,tint=(.8,.78,.76),dirt=.2,normal_depth=1.6)
s("stone_wall","stone_wall",uv_scale=.42,tint=(.86,.86,.88),dirt=.8,normal_depth=1.35,macro=.6)
s("stone_trim","stone_trim",uv_scale=.55,tint=(.86,.85,.86),wear_color=(.52,.50,.47),wear_amt=.55,dirt=.9,normal_depth=1.3,macro=.55)
s("stone_floor","rock",uv_scale=.42,tint=(.80,.79,.80),wear_color=(.45,.43,.41),wear_amt=.45,dirt=.6,normal_depth=1.5,macro=.7,wet=.9)
s("rock","rock",uv_scale=.45,tint=(.95,.94,.95),dirt=.5,normal_depth=1.4)
s("ash","ground",uv_scale=1.2,tint=(1.15,1.10,1.08),dirt=.2)
s("coal","rock",uv_scale=3.,tint=(.12,.11,.11),ember_base=1.2)
s("wax","skin",uv_scale=2.,tint=(2.1,2.1,2.0),dirt=.2,normal_depth=.3,rough_mul=.8)
s("cloth_red","cloth","cloth",tint=(.34,.045,.035),uv_scale=2.4)
s("cloth_dark","cloth","cloth",tint=(.075,.075,.09),uv_scale=2.4,tear=.8)
s("cloth_rag","cloth","cloth",tint=(.26,.215,.165),uv_scale=2.0,tear=.95)
s("cloth_king","cloth","cloth",tint=(.095,.055,.05),uv_scale=2.0,ember_edge=.22)
s("cloth_banner","cloth","cloth",tint=(.30,.05,.04),uv_scale=1.2,wind=1.)
w("terrain","terrain",dict(g_a="ground_a.webp",g_n="ground_n.webp",g_orm="ground_orm.webp",r_a="rock_a.webp",r_n="rock_n.webp",r_orm="rock_orm.webp"),{})
w("glass","glass",dict(tex_a="glass_a.webp",tex_n="glass_n.webp"),{})
w("grass","grass",dict(tex="grass.png"),{})
w("rock_far","far",{},dict(col=(.235,.225,.245),haze=(.37,.34,.35))); w("stone_far","far",{},dict(col=(.16,.15,.17),haze=(.36,.33,.34),y0=-15.,y1=60.))
def std(name,**p): open(f"{R}/{name}.tres","w").write('[gd_resource type="StandardMaterial3D" format=3]\n\n[resource]\n'+"\n".join(f"{k} = {v}" for k,v in p.items())+"\n")
std("void",albedo_color="Color(0.004, 0.004, 0.005, 1)",roughness=1.0,metallic_specular=0.0)
std("ember_eye",albedo_color="Color(0, 0, 0, 1)",emission_enabled="true",emission="Color(1, 0.36, 0.1, 1)",emission_energy_multiplier=3.0)
std("estus",albedo_color="Color(0.5, 0.2, 0.03, 1)",roughness=0.12,emission_enabled="true",emission="Color(1, 0.45, 0.08, 1)",emission_energy_multiplier=1.6)
s("shield","metal",uv_scale=1.6,tint=(.30,.055,.045),wear_color=(.66,.64,.60),wear_amt=.85,dirt=.7,metal_mul=.35,rough_mul=1.25)
