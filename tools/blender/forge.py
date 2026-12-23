"""Forgia: piastre d'armatura adattate al corpo per ray-casting, tessuti, bordi, rivetti, AO nei vertici.
Colore vertice: R = AO, G = usura bordi, B = variazione/strappo, A = 1."""
import math, random
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from scipy.ndimage import gaussian_filter

class Part:
    """Accumula geometria: vertici, facce, uv per angolo, pesi, usura, variazione, materiale."""
    def __init__(s): s.v=[]; s.f=[]; s.uv=[]; s.w=[]; s.g=[]; s.b=[]; s.m=[]
    def add(s, v, f, uv, w, g, b, m):
        o=len(s.v); s.v+= [tuple(x) for x in v]; s.w+=w; s.g+=list(g); s.b+=list(b)
        for k,x in enumerate(f): s.f.append([i+o for i in x]); s.uv.append(uv[k]); s.m.append(m)
    def mirror(s):
        r=Part(); sw=lambda n: n[:-2]+("_r" if n.endswith("_l") else "_l") if n[-2:] in("_l","_r") else n
        r.v=[(-x,y,z) for x,y,z in s.v]; r.f=[x[::-1] for x in s.f]; r.uv=[x[::-1] for x in s.uv]
        r.w=[{sw(k):a for k,a in x.items()} for x in s.w]; r.g=list(s.g); r.b=list(s.b); r.m=list(s.m); return r
    def merge(s,o):
        n=len(s.v); s.v+=o.v; s.f+=[[i+n for i in x] for x in o.f]; s.uv+=o.uv; s.w+=o.w; s.g+=o.g; s.b+=o.b; s.m+=o.m

def bvh_of(obj):
    me=obj.data; return BVHTree.FromPolygons([v.co.copy() for v in me.vertices],[tuple(p.vertices) for p in me.polygons])

def wf(w):  # normalizza la specifica dei pesi in funzione(u,v)
    if callable(w): return w
    if isinstance(w,str): return lambda u,v:{w:1.0}
    return lambda u,v:w

def normals(P, wrap):
    du=np.roll(P,-1,0)-np.roll(P,1,0) if wrap else np.gradient(P,axis=0)
    dv=np.gradient(P,axis=1); n=np.cross(du,dv); return n/(np.linalg.norm(n,axis=2,keepdims=True)+1e-9)

def grid(part, P, w, mat, thick=.0025, wrap=False, mask=None, rim=0., rimmat=None, wear=.008, b=None, flip=False, ridge=None, sides="uvUV", uvs=1.0, double=True):
    """P[nu,nv,3]: superficie esterna. mask[nu-1,nv-1]: celle piene. rim: raggio del bordo arrotolato."""
    nu,nv=P.shape[:2]; cu=nu if wrap else nu-1
    N=normals(P,wrap)
    if flip: N=-N
    W=wf(w); mask=np.ones((cu,nv-1),bool) if mask is None else mask
    Pn=np.concatenate([P,P[:1]],0) if wrap else P
    su=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(Pn[:, nv//2],axis=0),axis=1))]); sv=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P[nu//2],axis=0),axis=1))])
    UV=lambda i,j:(su[i]*uvs,sv[j]*uvs)
    dist=np.full((nu,nv),9.)
    du=np.linalg.norm(np.diff(P,axis=0),axis=2).mean(); dv=np.linalg.norm(np.diff(P,axis=1),axis=2).mean()
    I,J=np.meshgrid(range(nu),range(nv),indexing="ij")
    dist=np.minimum(J*dv,(nv-1-J)*dv)
    if not wrap: dist=np.minimum(dist,np.minimum(I*du,(nu-1-I)*du))
    G=np.clip(1-dist/max(wear,1e-6),0,1) if wear else np.zeros((nu,nv))
    if ridge is not None: G=np.maximum(G,ridge)
    B=np.full((nu,nv),random.random()) if b is None else b
    ws=[W(i/(max(cu,1)),j/(nv-1)) for i in range(nu) for j in range(nv)]
    idx=lambda i,j:(i%nu)*nv+j
    v=list(P.reshape(-1,3)); f=[]; uv=[]; g=list(G.ravel()); bb=list(B.ravel()); wt=list(ws)
    solid=thick>0 and double
    if solid:
        v+=list((P-N*thick).reshape(-1,3)); g+=list(G.ravel()*.5); bb+=list(B.ravel()); wt+=ws
    o2=nu*nv
    for i in range(cu):
        for j in range(nv-1):
            if not mask[i,j]: continue
            q=[idx(i,j),idx(i+1,j),idx(i+1,j+1),idx(i,j+1)]; u=[UV(i,j),UV(i+1,j),UV(i+1,j+1),UV(i,j+1)]
            if flip: q=q[::-1]; u=u[::-1]
            f.append(q); uv.append(u)
            if solid:
                f.append([x+o2 for x in q[::-1]]); uv.append(u[::-1])
                for (di,dj,a,c) in ((-1,0,(i,j+1),(i,j)),(1,0,(i+1,j),(i+1,j+1)),(0,-1,(i,j),(i+1,j)),(0,1,(i+1,j+1),(i,j+1))):
                    ii,jj=i+di,j+dj
                    if wrap: ii%=cu
                    if 0<=ii<cu and 0<=jj<nv-1 and mask[ii,jj]: continue
                    A,C=idx(*a),idx(*c); q2=[A,A+o2,C+o2,C]; u2=[UV(*a)]*2+[UV(*c)]*2
                    if flip: q2=q2[::-1]
                    f.append(q2); uv.append(u2)
    part.add(v,f,uv,wt,g,bb,mat)
    if rim:
        rm=rimmat or mat
        M=P-N*thick*.5
        if wrap:
            if "v" in sides: tube(part,M[:,0],rim,rm,[W(i/cu,0) for i in range(nu)],closed=True)
            if "V" in sides: tube(part,M[:,-1],rim,rm,[W(i/cu,1) for i in range(nu)],closed=True)
        else:
            loop=[]; lw=[]
            path=[("v",[(i,0) for i in range(nu)]),("U",[(nu-1,j) for j in range(nv)]),("V",[(i,nv-1) for i in range(nu-1,-1,-1)]),("u",[(0,j) for j in range(nv-1,-1,-1)])]
            if sides=="uvUV":
                for _,l in path:
                    for i,j in l[:-1]: loop.append(M[i,j]); lw.append(W(i/cu,j/(nv-1)))
                tube(part,np.array(loop),rim,rm,lw,closed=True)
            else:
                for s,l in path:
                    if s in sides: tube(part,np.array([M[i,j] for i,j in l]),rim,rm,[W(i/cu,j/(nv-1)) for i,j in l])

def tube(part, pts, r, mat, w, closed=False, n=6, wear=.8, uvs=1.0, caps=True):
    pts=np.asarray(pts,float); m=len(pts); r=np.broadcast_to(np.asarray(r,float),(m,))
    if not isinstance(w,list): w=[wf(w)(0,k/(m-1)) for k in range(m)]
    T=np.roll(pts,-1,0)-np.roll(pts,1,0) if closed else np.gradient(pts,axis=0)
    T/=np.linalg.norm(T,axis=1,keepdims=True)+1e-9
    a=np.array([0,0,1.]) if abs(T[0][2])<.9 else np.array([1.,0,0]); ring=[]; nrm=np.cross(T[0],a)
    for k in range(m):
        nrm=nrm-T[k]*nrm.dot(T[k]); nrm/=np.linalg.norm(nrm)+1e-9; bi=np.cross(T[k],nrm)
        for q in range(n): t=2*math.pi*q/n; ring.append(pts[k]+(nrm*math.cos(t)+bi*math.sin(t))*r[k])
    f=[];uv=[]; L=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))]); c=2*math.pi*r.mean()
    for k in range(m if closed else m-1):
        k2=(k+1)%m; l1=L[k]; l2=L[k+1] if k+1<m else L[k]+.01
        for q in range(n):
            q2=(q+1)%n; f.append([k*n+q,k*n+q2,k2*n+q2,k2*n+q]); uv.append([(q/n*c*uvs,l1*uvs),((q+1)/n*c*uvs,l1*uvs),((q+1)/n*c*uvs,l2*uvs),(q/n*c*uvs,l2*uvs)])
    if not closed and caps:
        f.append(list(range(n))[::-1]); uv.append([(0,0)]*n); f.append([(m-1)*n+q for q in range(n)]); uv.append([(0,0)]*n)
    part.add(ring,f,uv,[w[k] for k in range(m) for _ in range(n)],[wear]*(m*n),[.5]*(m*n),mat)

def lathe(part, prof, origin, axis, w, mat, n=32, ref=None, wear=.3, squash=(1,1), uvs=1., fn=None, wearf=None):
    """prof: [(raggio, altezza)] lungo axis."""
    ax=Vector(axis).normalized(); r=Vector(ref) if ref is not None else ax.orthogonal(); r=(r-ax*r.dot(ax)).normalized(); s=ax.cross(r); O=Vector(origin)
    V=[];F=[];U=[];G=[]; m=len(prof); L=0; Ls=[0]
    for k in range(1,m): L+=math.hypot(prof[k][0]-prof[k-1][0],prof[k][1]-prof[k-1][1]); Ls.append(L)
    rm=max(p[0] for p in prof)
    for k,(R,h) in enumerate(prof):
        for q in range(n):
            t=2*math.pi*q/n; rr=R*(fn(t,k/(m-1)) if fn else 1)
            V.append(O+ax*h+r*(math.cos(t)*rr*squash[0])+s*(math.sin(t)*rr*squash[1])); G.append(wearf(k/(m-1)) if wearf else wear)
    for k in range(m-1):
        for q in range(n):
            q2=(q+1)%n; F.append([k*n+q,k*n+q2,(k+1)*n+q2,(k+1)*n+q])
            c=2*math.pi*rm; U.append([(q/n*c*uvs,Ls[k]*uvs),((q+1)/n*c*uvs,Ls[k]*uvs),((q+1)/n*c*uvs,Ls[k+1]*uvs),(q/n*c*uvs,Ls[k+1]*uvs)])
    W=wf(w); part.add(V,F,U,[W(0,k/(m-1)) for k in range(m) for _ in range(n)],G,[random.random()]*len(V),mat)

def rivet(part,p,n,r,w,mat):
    lathe(part,[(r,0),(r*.95,r*.35),(r*.6,r*.75),(0.0001,r*.9)],p,n,w,mat,n=7,wear=.9)

class Fit:
    """Riferimento cilindrico attorno a un asse; il raggio viene letto dal corpo."""
    def __init__(s,bvh,a,b,front,rmax=.4): 
        s.bvh=bvh; s.a=Vector(a); s.b=Vector(b); s.ax=(s.b-s.a).normalized(); f=Vector(front); s.f=(f-s.ax*f.dot(s.ax)).normalized(); s.s=s.ax.cross(s.f); s.rmax=rmax
    def dir(s,ang): return s.f*math.cos(ang)+s.s*math.sin(ang)
    def surf(s,t0,t1,a0,a1,nu,nv,off=0.,smooth=1.5,ends=None,rmin=0.):
        """ang in gradi; off(u,v)->m; ends(u)->(dt0,dt1) per sagomare i bordi."""
        a0,a1=math.radians(a0),math.radians(a1); R=np.zeros((nu,nv)); T=np.zeros((nu,nv)); wrap=abs(a1-a0)>6.28
        for i in range(nu):
            u=i/(nu if wrap else nu-1); e=ends(u) if ends else (0,0); d=s.dir(a0+(a1-a0)*u)
            for j in range(nv):
                t=(t0+e[0])+((t1+e[1])-(t0+e[0]))*j/(nv-1); T[i,j]=t; c=s.a.lerp(s.b,t)
                h=s.bvh.ray_cast(c,d,s.rmax); R[i,j]=max(h[3] if h[0] else s.rmax*.6,rmin)
        R=gaussian_filter(R,smooth,mode=("wrap" if wrap else "nearest","nearest"))
        P=np.zeros((nu,nv,3))
        for i in range(nu):
            u=i/(nu if wrap else nu-1); d=s.dir(a0+(a1-a0)*u)
            for j in range(nv):
                o=off(u,j/(nv-1)) if callable(off) else off
                P[i,j]=s.a.lerp(s.b,T[i,j])+d*(R[i,j]+o)
        return P

def orient(part):
    """Rende coerente l'orientamento delle facce, isola per isola, e lo rivolge verso l'esterno.
    Isole chiuse: segno del volume. Isole aperte: si lanciano raggi dai due lati e vince quello piu' libero."""
    F=[list(f) for f in part.f]; V=[Vector(map(float,p)) for p in part.v]; E={}
    for i,f in enumerate(F):
        for a,b in zip(f,f[1:]+f[:1]): E.setdefault((min(a,b),max(a,b)),[]).append((i,a<b))
    N=[[] for _ in F]; free=[False]*len(F)
    for l in E.values():
        if len(l)==2: (i,x),(j,y)=l; N[i].append((j,x==y)); N[j].append((i,x==y))
        else:
            for i,_ in l: free[i]=True
    bvh=BVHTree.FromPolygons(V,[tuple(f) for f in F]); rng=np.random.default_rng(4); D=rng.normal(size=(14,3)); D=[Vector(x/np.linalg.norm(x)) for x in D]
    seen=[None]*len(F); flips=0
    for s in range(len(F)):
        if seen[s] is not None: continue
        seen[s]=False; isl=[s]
        for i in isl:
            for j,x in N[i]:
                if seen[j] is None: seen[j]=seen[i]!=x; isl.append(j)
        geo=[]; vol=0.
        for i in isl:
            q=[V[k] for k in F[i]]; n=Vector((0,0,0))
            for a,b in zip(q[1:-1],q[2:]): n+=(a-q[0]).cross(b-q[0])
            if seen[i]: n=-n
            c=sum(q,Vector((0,0,0)))/len(q); geo.append((n.length/2,c,n)); vol+=(c-V[F[s][0]]).dot(n)
        if not any(free[i] for i in isl): bad=vol<0
        else:
            A=np.array([g[0] for g in geo])+1e-12; pick=rng.choice(len(geo),size=min(48,len(geo)),p=A/A.sum()); up=dn=0.
            for k in pick:
                _,c,n=geo[k]
                if n.length<1e-12: continue
                n=n.normalized()
                for x in D:
                    x=x if x.dot(n)>0 else -x
                    for sg in(1,-1):
                        r=bvh.ray_cast(c+n*sg*2e-4,x*sg,4.); d=1. if r[0] is None else r[3]/4.
                        if sg>0: up+=d
                        else: dn+=d
            bad=dn>up*1.04
        for i in isl:
            if seen[i]!=bad: part.f[i]=list(part.f[i])[::-1]; part.uv[i]=list(part.uv[i])[::-1]; flips+=1
    print("orient: %d/%d facce girate"%(flips,len(F)),flush=True)

def build(name, part, mats, arm=None, ao=True, extra=None, smooth_angle=50, ao_dist=.22, ao_rays=28, ground=False):
    """Crea l'oggetto finale con materiali, pesi, colori ed eventuale parenting all'armatura."""
    if arm is None: orient(part)
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(map(float,x)) for x in part.v],[],part.f)
    ul=me.uv_layers.new(name="UVMap"); k=0
    names=[]; 
    for m in part.m:
        if m not in names: names.append(m)
    for n in names: me.materials.append(mats(n))
    me.polygons.foreach_set("material_index",[names.index(m) for m in part.m])
    ul.data.foreach_set("uv",[c for x in part.uv for p in x for c in p])
    me.polygons.foreach_set("use_smooth",[True]*len(me.polygons))
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    me.update()
    gs={}
    for i,w in enumerate(part.w):
        s=sum(w.values()) or 1
        for b,x in w.items():
            if x/s>.004: gs.setdefault(b,[]).append((i,x/s))
    for b,l in gs.items():
        vg=o.vertex_groups.new(name=b)
        for i,x in l: vg.add([i],x,"REPLACE")
    A=np.ones(len(part.v))
    if ao: A=bake_ao(me,ao_dist,ao_rays,ground)
    ca=me.color_attributes.new(name="Col",type="FLOAT_COLOR",domain="POINT")
    C=np.stack([A,np.clip(part.g,0,1),np.clip(part.b,0,1),np.ones(len(A))],1).astype(np.float32)
    ca.data.foreach_set("color",C.ravel()); me.color_attributes.active_color=ca
    try: me.color_attributes.render_color_index=0
    except Exception: pass
    bm=bmesh.new(); bm.from_mesh(me)
    lim=math.radians(smooth_angle)
    for e in bm.edges:
        if len(e.link_faces)==2 and e.calc_face_angle(0)>lim: e.smooth=False
    bm.to_mesh(me); bm.free()
    if arm:
        o.parent=arm; md=o.modifiers.new("Armature","ARMATURE"); md.object=arm
    return o

_dirs=None
def bake_ao(me,dist,rays,ground=False):
    global _dirs
    rng=np.random.default_rng(1); d=rng.normal(size=(rays,3)); d/=np.linalg.norm(d,axis=1,keepdims=True)
    vs=[v.co.copy() for v in me.vertices]; bvh=BVHTree.FromPolygons(vs,[tuple(p.vertices) for p in me.polygons])
    out=np.ones(len(vs)); D=[Vector(x) for x in d]
    for i,v in enumerate(me.vertices):
        n=v.normal; c=v.co+n*.0025; h=0.
        for x in D:
            q=(x+n); 
            if q.length<1e-3: continue
            q.normalize(); r=bvh.ray_cast(c,q,dist)
            if r[0]: h+=1-(r[3]/dist)**.7*.6
            elif ground and q.z<0 and c.z+q.z*dist<0: h+=.6
        out[i]=1-h/rays
    return np.clip(out,0,1)**1.1

_PREV=dict(steel=(.45,.46,.48,1,.35),steel_dark=(.12,.12,.13,1,.45),gold=(.6,.42,.16,1,.35),mail=(.2,.2,.21,1,.5),leather=(.14,.08,.05,0,.7),
  cloth_red=(.22,.03,.03,0,.95),cloth_dark=(.06,.06,.07,0,.95),skin=(.32,.27,.22,0,.6),void=(0,0,0,0,1),ember=(1,.25,.03,0,1),bone=(.6,.55,.42,0,.7),wood=(.2,.12,.07,0,.8),cloth_rag=(.2,.17,.13,0,.95))
def mats(n):
    m=bpy.data.materials.get(n)
    if m: return m
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes.get("Principled BSDF"); c=_PREV.get(n,(.35,.35,.35,0,.8))
    b.inputs["Base Color"].default_value=(*c[:3],1); b.inputs["Metallic"].default_value=c[3]; b.inputs["Roughness"].default_value=c[4]
    if n=="ember": b.inputs["Emission Color"].default_value=(1,.3,.05,1); b.inputs["Emission Strength"].default_value=4
    return m

def from_object(part,o,mat,b=.5):
    """Converte un oggetto Blender (es. corpo con pesi) in geometria di una Part."""
    me=o.data; nm={g.index:g.name for g in o.vertex_groups}; ul=me.uv_layers.active
    w=[{nm[g.group]:g.weight for g in v.groups} or {"pelvis":1.} for v in me.vertices]
    f=[];uv=[]
    for p in me.polygons: f.append(list(p.vertices)); uv.append([tuple(ul.data[l].uv) for l in p.loop_indices])
    part.add([v.co[:] for v in me.vertices],f,uv,w,[0]*len(me.vertices),[b]*len(me.vertices),mat)
    bpy.data.objects.remove(o)
