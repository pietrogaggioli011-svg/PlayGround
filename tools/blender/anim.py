"""Animatore procedurale: canali interpolati (PCHIP) + IK analitica a due ossa, cotto in fcurve.
Spazio del personaggio: (r, u, f) = destra, su, avanti.  Angoli in gradi.
  pel=(r,u,f) spostamento bacino [m];  pr=(pitch,yaw,roll) bacino;  sp=(pitch,yaw,roll) schiena
  hd=(pitch,yaw,roll) testa;  look = quanto la testa resta orientata in avanti
  hr/hl = polso rispetto alla spalla, in lunghezze di braccio, nel riferimento del petto
  tip/edge = direzione lama e filo (petto);  sh = normale dello scudo;  two = 1 impugnatura a due mani
  fl/fr = piede (r,u,f) [m];  al/ar = (yaw, pitch tallone);  tuck = piedi solidali al bacino"""
import math, json
import numpy as np, bpy
from mathutils import Vector, Matrix, Quaternion
from scipy.interpolate import PchipInterpolator, CubicSpline
FPS=30
V=lambda r,u,f: Vector((-r,-f,u))
def eul(p,y=0,r=0): return Matrix.Rotation(math.radians(y),3,"Z")@Matrix.Rotation(math.radians(p),3,"X")@Matrix.Rotation(math.radians(-r),3,"Y")
def ortho(d,p):
    x=d.normalized(); y=p-x*p.dot(x)
    if y.length<1e-5: y=x.orthogonal()
    y.normalize(); return Matrix((x,y,x.cross(y))).transposed()
def slerpm(a,b,t):
    t=min(1.,max(0.,t)); return a.to_quaternion().slerp(b.to_quaternion(),t).to_matrix()
def frac(R,t): return Quaternion().slerp(R.to_quaternion(),min(1.,max(0.,t))).to_matrix()

class Rig:
    def __init__(s,arm):
        s.arm=arm; s.b={}; s.order=[]
        for b in arm.data.bones: s.b[b.name]=dict(m=b.matrix_local.copy(),R=b.matrix_local.to_3x3(),h=b.head_local.copy(),t=b.tail_local.copy(),p=b.parent.name if b.parent else None); s.order.append(b.name)
        J=lambda n:s.b[n]["h"]; s.J=J
        s.La={x:(J(f"lowerarm_{x}")-J(f"upperarm_{x}")).length for x in "lr"}; s.Lb={x:(J(f"hand_{x}")-J(f"lowerarm_{x}")).length for x in "lr"}
        s.Ta={x:(J(f"calf_{x}")-J(f"thigh_{x}")).length for x in "lr"}; s.Tb={x:(J(f"foot_{x}")-J(f"calf_{x}")).length for x in "lr"}
        s.wlen=1.0; s.arml=s.La["l"]+s.Lb["l"]; s.k=J("pelvis").z/.967
    def solve(s,c):
        D={};pos={}; J=s.J
        def put(n,R): 
            p=s.b[n]["p"]; pos[n]=pos[p]+D[p]@(J(n)-J(p)); D[n]=R
        pos["Root"]=J("Root").copy(); D["Root"]=Matrix.Identity(3)
        pos["pelvis"]=J("pelvis")+V(*c["pel"])*s.k; D["pelvis"]=eul(*c["pr"])
        S=eul(*c["sp"]); 
        for n,t in(("spine_01",.3),("spine_02",.3),("spine_03",.4)): put(n,D[s.b[n]["p"]]@frac(S,t))
        C=D["spine_03"]; H=slerpm(C,Matrix.Identity(3),c["look"][0])@eul(*c["hd"])
        put("neck_01",slerpm(C,H,.45)); put("head",H)
        # braccio destro
        def arm(x,wrist,elb,handR,sho):
            sg=1 if x=="r" else -1
            cl=f"clavicle_{x}"; d=(wrist-(pos["spine_03"]+C@(J(f"upperarm_{x}")-J("spine_03")))); d=C.transposed()@d/s.arml
            up=max(-.2,min(1,d.z))*24+sho[0]; fw=max(-.6,min(1,-d.y))*16+sho[1]
            put(cl,C@eul(0,fw*sg*1.,-up*sg)); u,l,h=f"upperarm_{x}",f"lowerarm_{x}",f"hand_{x}"
            pos[u]=pos[cl]+D[cl]@(J(u)-J(cl)); A=pos[u]; v=wrist-A; L=min(max(v.length,.18*s.arml),.996*(s.La[x]+s.Lb[x])); v=v.normalized(); wr=A+v*L
            a=(s.La[x]**2-s.Lb[x]**2+L*L)/(2*L); hgt=math.sqrt(max(s.La[x]**2-a*a,0)); po=C@V(elb[0]*sg,elb[1],elb[2]); po=(po-v*po.dot(v)).normalized(); E=A+v*a+po*hgt
            r0=J(l)-J(u); r1=J(h)-J(l); n0=-(r0.cross(r1)); 
            pr=(J(u)+J(h))*.5; bend0=(J(l)-pr); D[u]=ortho(E-A,po)@ortho(r0,bend0).transposed(); D[l]=ortho(wr-E,po)@ortho(r1,bend0).transposed(); pos[l]=E; pos[h]=wr
            if handR is None: D[h]=D[l].copy()
            else:
                q=(D[l].transposed()@handR).to_quaternion(); ang=q.angle if q.angle<=math.pi else q.angle-2*math.pi
                lim=math.radians(82)
                ax=(J(h)-J(l)).normalized(); tw=2*math.atan2(Vector((q.x,q.y,q.z)).dot(ax),q.w); tw=(tw+math.pi)%(2*math.pi)-math.pi
                D[l]=D[l]@Matrix.Rotation(max(-1.5,min(1.5,tw*.62)),3,ax); q=(D[l].transposed()@handR).to_quaternion()
                if q.w<0: q=-q
                if q.angle>lim: q=Quaternion().slerp(q,lim/q.angle)
                D[h]=D[l]@q.to_matrix()
        Sr=pos["spine_03"]+C@(J("upperarm_r")-J("spine_03")); Sl=pos["spine_03"]+C@(J("upperarm_l")-J("spine_03"))
        tip=(C@V(*c["tip"])).normalized(); wr0=Sr+C@V(*c["hr"])*s.arml; gn=c["gnd"][0]
        if wr0.z<.07: wr0.z=.07
        lo=(.035-wr0.z)/s.wlen
        if gn>0 and tip.z<lo: # la punta non attraversa il suolo
            hz=Vector((tip.x,tip.y,0)); hz=hz.normalized() if hz.length>.05 else (C@V(0,0,1)*Vector((1,1,0)) if False else Vector((0,-1,0))); z=max(-.98,tip.z+(lo-tip.z)*gn); tip=(hz*math.sqrt(1-z*z)+Vector((0,0,z))).normalized()
        ed=C@V(*c["edge"]); ed=(ed-tip*ed.dot(tip)).normalized(); Wp=Matrix((tip.cross(ed),tip,ed)).transposed()
        G=lambda x:s.b[f"grip_{x}"]["R"]
        HR=Wp@G("r").transposed()
        arm("r",wr0,c["er"],HR,c["cr"])
        gr=pos["hand_r"]+D["hand_r"]@(J("grip_r")-J("hand_r")); Wr=D["hand_r"]@G("r")
        wl=Sl+C@V(-c["hl"][0],c["hl"][1],c["hl"][2])*s.arml; HL=None; t=c["two"][0]
        if wl.z<.06: wl.z=.06
        sn=(C@V(*c["sh"])).normalized()
        if t<.999:
            fwd=(wl-Sl); q=C@V(-c["el"][0],c["el"][1],c["el"][2]); HL=None
        if t>.001:
            HL2=Wr@G("l").transposed(); g=gr-Wr.col[1]*c["gap"][0]*s.k; w2=g-HL2@(J("grip_l")-J("hand_l")); wl=wl.lerp(w2,t); HL=HL2
        arm("l",wl,c["el"],HL if t>.5 else None,c["cl"])
        if t<=.5 and c["shk"][0]>.01: # ruota l'avambraccio finché lo scudo guarda sn
            ax=(pos["hand_l"]-pos["lowerarm_l"]).normalized(); cur=D["lowerarm_l"]@s.b["shield_l"]["R"].col[2]; a=cur-ax*cur.dot(ax); b=sn-ax*sn.dot(ax)
            if b.length>.05:
                an=math.atan2(a.cross(b).dot(ax),a.dot(b))*c["shk"][0]; R=Matrix.Rotation(an,3,ax); D["lowerarm_l"]=R@D["lowerarm_l"]; D["hand_l"]=D["lowerarm_l"].copy()
        for x in "lr": # dita
            g=c["g"+x][0]; yy=s.b[f"grip_{x}"]["R"].col[1]; zz=s.b[f"grip_{x}"]["R"].col[2]; palm=(J(f"grip_{x}")-J(f"hand_{x}")); sgn=1 if yy.cross(zz).dot(palm)<0 else -1
            for fn in("index","middle","ring","pinky"):
                for q,an in((1,62),(2,78),(3,48)): put(f"{fn}_0{q}_{x}",D[f"{fn}_0{q-1}_{x}" if q>1 else f"hand_{x}"]@Matrix.Rotation(math.radians(-an*(.12+.88*g))*sgn,3,yy))
            for q,an in((1,18),(2,30),(3,34)): put(f"thumb_0{q}_{x}",D[f"thumb_0{q-1}_{x}" if q>1 else f"hand_{x}"]@Matrix.Rotation(math.radians(an*g)*sgn,3,yy))
        for x,sg in(("r",1),("l",-1)): # gambe
            f=c["f"+x]; yaw,pit=c["a"+x]; T=f"thigh_{x}"; K=f"calf_{x}"; F=f"foot_{x}"; B=f"ball_{x}"; put(T,D["pelvis"])
            an=J(F); ba=J(B); base=V(f[0],f[1],f[2])*s.k; Ry=eul(0,-yaw*sg); R=Ry@eul(pit)
            an0=Vector((base.x,base.y,base.z+an.z)); piv=(ba-an) if pit>0 else Vector((0,.045,-an.z)); ank=an0+Ry@piv-R@piv
            tk=c["tuck"][0]
            if tk>.001: 
                q=pos["pelvis"]+D["pelvis"]@(V(f[0],f[1],f[2])*s.k+Vector((0,0,an.z))-Vector((0,0,J("pelvis").z))); ank=ank.lerp(q,tk); R=slerpm(R,D["pelvis"]@R,tk); Ry=slerpm(Ry,D["pelvis"]@Ry,tk)
            A=pos[T]; v=ank-A; L=min(max(v.length,.25*(s.Ta[x]+s.Tb[x])),.9985*(s.Ta[x]+s.Tb[x])); v.normalize(); ank=A+v*L
            a=(s.Ta[x]**2-s.Tb[x]**2+L*L)/(2*L); hgt=math.sqrt(max(s.Ta[x]**2-a*a,0)); po=(slerpm(D["pelvis"],Ry,.6)@V(c["kn"][0]*sg,0,1)); po=(po-v*po.dot(v)).normalized(); kn=A+v*a+po*hgt; r0=J(K)-J(T); r1=J(F)-J(K); fw=Vector((0,-1,0))
            D[T]=ortho(kn-A,po)@ortho(r0,fw).transposed(); D[K]=ortho(ank-kn,po)@ortho(r1,fw).transposed(); pos[K]=kn; pos[F]=ank; D[F]=R; pos[B]=ank+R@(ba-an); D[B]=slerpm(R,Ry,.85) if pit>0 else R.copy()
        out={}
        for n in D:
            p=s.b[n]["p"]; W=D[n]@s.b[n]["R"]; 
            if p is None: L=s.b[n]["R"].transposed()@W; loc=Vector()
            else:
                r=(s.b[p]["R"].transposed()@s.b[n]["R"]); PW=D[p]@s.b[p]["R"]; L=(PW@r).transposed()@W; loc=None
                if n=="pelvis": loc=(PW@r).transposed()@(pos[n]-(pos[p]+D[p]@(J(n)-J(p))))
            out[n]=(L.to_quaternion(),loc)
        s.last=(D,pos); return out

DEF=dict(pel=(0,-.02,0),pr=(0,0,0),sp=(0,0,0),hd=(0,0,0),look=(.8,),hr=(.12,-.85,.2),hl=(.12,-.85,.2),er=(.55,-.6,-.6),el=(.55,-.6,-.6),cr=(0,0),cl=(0,0),tip=(0,0,1),edge=(0,-1,0),
  sh=(-1,0,.3),shk=(1,),two=(0,),gap=(.17,),gl=(1,),gr=(1,),fl=(-.11,0,.12),fr=(.13,0,-.14),al=(12,0),ar=(28,0),tuck=(0,),kn=(.25,),gnd=(1,))
class Clip:
    def __init__(s,name,length,loop=False,**ev): s.name=name; s.L=length; s.loop=loop; s.keys={}; s.ev=ev; s.fn=None; s.base={}
    def k(s,t,**c):
        for n,v in c.items(): s.keys.setdefault(n,{})[t]=np.atleast_1d(np.array(v,float))
        return s
    def pose(s,base): s.base=base; return s
    def full(s,t,base,**c): return s.k(t,**{**base,**c})
    def sampler(s):
        I={}
        for n,d in DEF.items():
            ks=s.keys.get(n)
            if not ks: v=np.atleast_1d(np.array(s.base.get(n,d),float)); I[n]=lambda t,v=v:v; continue
            ks=dict(ks)
            if 0 not in ks and not s.loop: ks[0]=np.atleast_1d(np.array(s.base.get(n,d),float))
            T=sorted(ks); Y=np.array([ks[t] for t in T])
            if len(T)==1: I[n]=lambda t,v=Y[0]:v; continue
            if s.loop:
                if T[-1]<s.L-1e-6: T=T+[s.L+T[0]]; Y=np.vstack([Y,Y[:1]])
                T2=[t-s.L for t in T[:-1]]+list(T)+[t+s.L for t in T[1:]]; Y2=np.vstack([Y[:-1],Y,Y[1:]]); f=PchipInterpolator(T2,Y2)
            else: f=PchipInterpolator(T,Y)
            I[n]=lambda t,f=f,a=T[0],b=T[-1],lp=s.loop: f(t if lp else min(max(t,a),b))
        def at(t):
            c={n:tuple(float(x) for x in f(t)) for n,f in I.items()}
            if s.fn: s.fn(t,c)
            return c
        return at

def bake(rig,clips):
    arm=rig.arm; arm.animation_data_create(); skip=[n for n in rig.order if n.startswith(("cape","tab"))]
    for pb in arm.pose.bones: pb.rotation_mode="QUATERNION"
    for cl in clips:
        n=int(round(cl.L*FPS))+1; at=cl.sampler(); fr=[rig.solve(at(i/FPS)) for i in range(n)]
        act=bpy.data.actions.new(cl.name); act.use_fake_user=True
        slot=act.slots.new(id_type="OBJECT",name=arm.name); lay=act.layers.new("L"); st=lay.strips.new(type="KEYFRAME"); cb=st.channelbag(slot,ensure=True)
        X=np.arange(n,dtype=float)
        for b in fr[0]:
            Q=[]; last=None
            for f in fr:
                q=f[b][0]
                if last is not None and last.dot(q)<0: q=-q
                last=q; Q.append(q[:])
            Q=np.array(Q); chans=[("rotation_quaternion",i,Q[:,i]) for i in range(4)]
            if fr[0][b][1] is not None and b=="pelvis": P=np.array([f[b][1][:] for f in fr]); chans+=[("location",i,P[:,i]) for i in range(3)]
            for dp,i,y in chans:
                fc=cb.fcurves.new(f'pose.bones["{b}"].{dp}',index=i); fc.keyframe_points.add(n); fc.keyframe_points.foreach_set("co",np.stack([X,y],1).ravel()); fc.keyframe_points.foreach_set("interpolation",[1]*n); fc.update()
        tr=arm.animation_data.nla_tracks.new(); tr.name=cl.name; s=tr.strips.new(cl.name,0,act)
        try: s.action_slot=slot
        except Exception: pass
        tr.mute=True

def gait(name,period,stride,direc=0.,duty=.62,lift=.10,kick=.0,bob=.022,sway=.025,lean=4,width=.10,crouch=.03,yawp=6,yaws=8,base={},arm=None,toe=18,heel=42,feet_yaw=(8,12),**ev):
    """Ciclo di passo: appoggio a velocità costante (niente pattinamento), volo con stacco e flessione."""
    cl=Clip(name,period,True,speed=stride/(period*duty),**ev).pose(base); a=math.radians(direc); dx,dz=math.sin(a),math.cos(a); fwd=max(0,math.cos(a)); back=max(0,-math.cos(a)); side=abs(math.sin(a))
    def foot(p):
        p%=1.
        if p<duty:
            q=p/duty; x=stride*(.5-q); y=0; pit=0
            if q<.16: pit=-toe*(1-q/.16)**1.5*fwd + heel*.6*(1-q/.16)*back
            if q>.62: pit=heel*((q-.62)/.38)**1.4*(fwd+.3*side)
            return x,y,pit
        q=(p-duty)/(1-duty); e=q*q*(3-2*q); v0=-stride/duty*(1-duty)  # hermite con velocità continua
        h00=2*q**3-3*q*q+1; h10=q**3-2*q*q+q; h01=1-h00; h11=q**3-q*q; x=h00*(-stride/2)+h10*v0+h01*stride/2+h11*v0
        y=lift*math.sin(math.pi*q)**1.3+kick*math.sin(math.pi*min(1,q*1.5))**2*(q<.667); pit=(heel*(fwd+.3*side)*(1-q)**1.2*(1+.4*math.sin(q*math.pi)) - toe*fwd*q**2 + heel*.6*back*q**2)
        return x,y,pit
    def fn(t,c):
        ph=t/period
        for x,o,sg in(("r",0.,1),("l",.5,-1)):
            d,y,p=foot(ph+o); c["f"+x]=(sg*width+d*dx,y,d*dz); c["a"+x]=(feet_yaw[0 if x=="l" else 1],p)
        w=2*math.pi*ph; mid=duty/2 # metà appoggio destro
        s=math.sin(w-2*math.pi*mid+math.pi/2)
        c["pel"]=(c["pel"][0]+sway*s,c["pel"][1]-crouch+bob*math.cos(2*(w-2*math.pi*mid))*(1 if duty>.5 else -1),c["pel"][2])
        co=math.cos(w); 
        c["pr"]=(c["pr"][0]+lean*.4*(fwd-back*.4),c["pr"][1]+yawp*co*(fwd-back),c["pr"][2]-2.5*s+lean*.3*dx); c["sp"]=(c["sp"][0]+lean*.6*(fwd-back*.3),c["sp"][1]-yaws*co*(fwd-back),c["sp"][2]+2.5*s)
        if arm: arm(c,co,w)
    cl.fn=fn; return cl
