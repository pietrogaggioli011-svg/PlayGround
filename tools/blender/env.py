"""Kit architettonico gotico, natura e terreno. Uso: python env.py [gruppo]. Unità: metri, Z in su; fronte = -Y (= +Z Godot)."""
import sys, os, math, random
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
from mathutils import Vector, Matrix, noise as mn
import mh, forge as F
from forge import Part, tube, lathe
W="x"; pi=math.pi
def sm(a,b,x): t=min(max((x-a)/(b-a),0),1); return t*t*(3-2*t)
def nz(p,s=1.,o=0.): return mn.noise(Vector((p[0]*s+o,p[1]*s+o*.7,p[2]*s-o)))
def addf(P,v,f,mat,g=0.,b=None):
    """Facce con UV a proiezione cubica in metri."""
    v=[Vector(x) for x in v]; uv=[]
    for q in f:
        n=Vector((0,0,0)); 
        for i in range(len(q)): a,c=v[q[i]],v[q[(i+1)%len(q)]]; n+=Vector(((a.y-c.y)*(a.z+c.z),(a.z-c.z)*(a.x+c.x),(a.x-c.x)*(a.y+c.y)))
        ax=max(range(3),key=lambda k:abs(n[k])); uv.append([((v[i].y,v[i].z) if ax==0 else (v[i].x,v[i].z) if ax==1 else (v[i].x,v[i].y)) for i in q])
    m=len(v); P.add([x[:] for x in v],f,uv,[{W:1.}]*m,g if hasattr(g,"__len__") else [g]*m,b if hasattr(b,"__len__") else [random.random() if b is None else b]*m,mat)
def block(P,c,s,mat,rot=None,r=.02,sub=None,amp=.0,seed=None,taper=0.):
    """Parallelepipedo a spigoli smussati, irregolare."""
    c=Vector(c); hs=Vector(s)/2; r=min(r,min(hs)*.9); seed=random.random()*100 if seed is None else seed
    n=[max(1,min(12,int(round(2*h/(sub or 9e9))))) for h in hs]; V={};L=[];f=[];g=[]
    def vid(k,p,wear):
        if k not in V: V[k]=len(L); L.append(p); g.append(wear)
        return V[k]
    cs=[[-h]+[(-h+r)+(2*(h-r))*i/m for i in range(m+1)]+[h] for h,m in zip(hs,n)]
    def P3(ix):
        q=Vector([cs[a][ix[a]] for a in range(3)]); inn=Vector([max(-hs[a]+r,min(hs[a]-r,q[a])) for a in range(3)]); d=q-inn; k=sum(1 for a in range(3) if ix[a] in(0,len(cs[a])-1))
        if d.length>1e-9: q=inn+d.normalized()*r
        if amp: q=q+Vector((nz(q+c,1.3,seed),nz(q+c,1.3,seed+9),nz(q+c,1.3,seed+17)))*amp+Vector((nz(q+c,5,seed),nz(q+c,5,seed+5),nz(q+c,5,seed+3)))*amp*.35
        if taper: t=(q.z/hs.z+1)/2; q.x*=1-taper*t; q.y*=1-taper*t
        return q,(.9 if k>=2 else .25 if d.length>1e-9 else 0)
    for a in range(3):
        b_,c_=(a+1)%3,(a+2)%3; m=[len(cs[k]) for k in range(3)]
        for side in(0,m[a]-1):
            for i in range(m[b_]-1):
                for j in range(m[c_]-1):
                    q=[]
                    for di,dj in((0,0),(1,0),(1,1),(0,1)): ix=[0]*3; ix[a]=side; ix[b_]=i+di; ix[c_]=j+dj; p,w=P3(ix); q.append(vid(tuple(ix),p,w))
                    f.append(q if side else q[::-1])
    R=Matrix.Rotation(rot[2],3,"Z")@Matrix.Rotation(rot[1],3,"Y")@Matrix.Rotation(rot[0],3,"X") if rot else Matrix.Identity(3); addf(P,[R@p+c for p in L],f,mat,g)
def sweep(P,prof,path,up,mat,closed=False,g=.15,cap=True,wearp=None):
    """prof: [(a,b)] a lungo 'laterale' (= tangente x up), b lungo up; path: lista di punti; up: funzione(i)->Vector."""
    n=len(path); m=len(prof); path=[Vector(p) for p in path]; v=[];f=[];gg=[]
    for i in range(n):
        T=(path[(i+1)%n]-path[i-1]) if closed or 0<i<n-1 else (path[1]-path[0] if i==0 else path[-1]-path[-2]); T.normalize(); U=up(i) if callable(up) else Vector(up); U=(U-T*U.dot(T)).normalized(); S=T.cross(U)
        for k,(a,b) in enumerate(prof): v.append(path[i]+S*a+U*b); gg.append(wearp[k] if wearp else g)
    for i in range(n if closed else n-1):
        for k in range(m): j=(i+1)%n; k2=(k+1)%m; f.append([i*m+k,j*m+k,j*m+k2,i*m+k2])
    if cap and not closed: f.append(list(range(m))[::-1]); f.append([(n-1)*m+k for k in range(m)])
    # orientamento
    c=sum((Vector(x) for x in v[:m]),Vector())/m; q=f[0]; a,b,d=[Vector(v[t]) for t in q[:3]]; nn=(b-a).cross(d-a)
    if nn.dot((a+Vector(v[q[2]]))/2-c)<0: f=[x[::-1] for x in f]
    addf(P,v,f,mat,gg)
def ogive(w,h0,h1,n=14,z0=0.):
    """Contorno di un'apertura ogivale: dal piede sinistro al piede destro (x,z)."""
    r=((h1-h0)**2+(w/2)**2)/(w); L=[(-w/2,z0),(-w/2,z0+(h0-z0)*.5)]; a1=math.asin(min(1,(h1-h0)/r))
    for i in range(n+1): t=a1*i/n; L.append((-w/2+r-r*math.cos(t),h0+r*math.sin(t)))
    return L+[(-x,z) for x,z in L[-2::-1]]
def opening(P,inn,out,y0,y1,mat,reveal="stone_trim"):
    """Muro con apertura: raccorda contorno interno ed esterno (stesso numero di punti)."""
    n=len(inn); m=5; v=[];f=[]
    for y in(y0,y1):
        for k in range(m):
            t=k/(m-1)
            for i in range(n): v.append((inn[i][0]+(out[i][0]-inn[i][0])*t,y,inn[i][1]+(out[i][1]-inn[i][1])*t))
    for s in range(2):
        for k in range(m-1):
            for i in range(n-1): a=s*m*n+k*n+i; q=[a,a+1,a+1+n,a+n]; f.append(q[::-1] if s==0 else q)
    a=(m-1)*n
    for i in range(n-1): f.append([a+i,a+i+1,m*n+a+i+1,m*n+a+i][::1])
    addf(P,v,f,mat); v=[];f=[]
    for y in(y0,y1): v+=[(x,y,z) for x,z in inn]
    for i in range(n-1): f.append([i,n+i,n+i+1,i+1])
    addf(P,v,f,reveal,.2)
def rect_for(inn,w,h,z0=0.):
    """Punti sul rettangolo esterno corrispondenti al contorno interno."""
    n=len(inn); L=[]; m=n//2
    for i,(x,z) in enumerate(inn):
        if i==0 or i==n-1: L.append((math.copysign(w/2,x),z0)); continue
        s=-1 if i<=m else 1; j=i if i<=m else n-1-i; t=j/m; d=t*(h-z0+w/2); L.append((s*w/2,z0+d) if d<h-z0 else (s*(w/2-(d-(h-z0))),h))
    return L
MOLD=[(-.22,-.10),(-.22,.02),(-.16,.05),(-.13,.11),(-.05,.15),(.05,.15),(.13,.11),(.16,.05),(.22,.02),(.22,-.10)]
KIT={}
def kit(fn): KIT[fn.__name__]=fn; return fn
# ---------------------------------------------------------------- architettura
@kit
def pilastro(P,H=8.,broken=None):
    top=broken or H; block(P,(0,0,.20),(1.75,1.75,.40),"stone_trim",r=.05,sub=.6,amp=.02); lathe(P,[(.86,.40),(.86,.55),(.78,.60),(.72,.66),(.74,.74),(.66,.82),(.60,.86),(.30,.87)],(0,0,0),(0,0,1),W,"stone_trim",n=32,wearf=lambda q:.35)
    def shape(t,k): return .82+.20*abs(math.cos(t*2))**6+.10*abs(math.sin(t*2))**10
    z=.86; pr=[(.60,z)]
    while z<top-1.0*(broken is None): z=min(z+.8,top-(1.0 if broken is None else 0)); pr+=[(.60,z-.02),(.592,z),(.60,z+.02)]
    n=48; ax=0
    lathe(P,pr,(0,0,0),(0,0,1),W,"stone_trim",n=n,fn=shape,wear=.08)
    if broken:
        c=len(P.v)-n; 
        for q in range(n): x,y,zz=P.v[c+q]; P.v[c+q]=(x,y,zz+.55*nz((x*1.7,y*1.7,1),1.5,3)+.25*x)
        P.v.append((0,0,top-.10)); P.w.append({W:1.}); P.g.append(.2); P.b.append(.5)
        for q in range(n): P.f.append([c+q,c+(q+1)%n,len(P.v)-1]); P.uv.append([(P.v[c+q][0],P.v[c+q][1]),(P.v[c+(q+1)%n][0],P.v[c+(q+1)%n][1]),(0,0)]); P.m.append("stone_trim")
        return
    lathe(P,[(.60,H-1.02),(.68,H-.99),(.68,H-.94),(.60,H-.90),(.62,H-.70),(.72,H-.45),(.86,H-.28),(.90,H-.24),(.90,H-.16),(.80,H-.14)],(0,0,0),(0,0,1),W,"stone_trim",n=32,wearf=lambda q:.3)
    for q in range(16): # foglie del capitello
        a=q/16*2*pi; d=Vector((math.cos(a),math.sin(a),0)); p=Vector((0,0,H-.86)); tube(P,[p+d*(.62+.02*k+.028*k*k)+Vector((0,0,.13*k-.012*k*k)) for k in range(5)],[.055,.075,.07,.05,.03],"stone_trim",W,n=6,wear=.4)
    block(P,(0,0,H-.07),(1.75,1.75,.16),"stone_trim",r=.03)
@kit
def pilastro_rotto(P): pilastro(P,8.,3.1)
@kit
def tronco_colonna(P):
    n=40; L=2.6; v=[];f=[]
    for i in range(9):
        for q in range(n): t=q/n*2*pi; r=.60*(.82+.20*abs(math.cos(t*2))**6+.10*abs(math.sin(t*2))**10); x=-L/2+L*i/8+(.35*nz((math.cos(t),math.sin(t),i),1.4,5) if i in(0,8) else 0); v.append((x,math.cos(t)*r,math.sin(t)*r+.52))
    for i in range(8):
        for q in range(n): f.append([i*n+q,(i+1)*n+q,(i+1)*n+(q+1)%n,i*n+(q+1)%n])
    f+= [list(range(n)),[8*n+q for q in range(n)][::-1]]; addf(P,v,f,"stone_trim",.1)
@kit
def arco(P,w=6.,rise=4.2,t=.95,broken=0): # arco trasversale tra due pilastri, imposta a z=0
    o=ogive(w-1.2,0,rise-.3,16); pts=[Vector((x,0,z)) for x,z in o[1:-1]]
    if broken: pts=pts[:int(len(pts)*broken)]
    pr=[(-t/2,0),(-t/2,.42),(t/2,.42),(t/2,0),(t*.30,-.07),(t*.24,-.18),(0,-.27),(-t*.24,-.18),(-t*.30,-.07)]
    def up(i): 
        p=pts[i]; q=pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]; return Vector((-q.z,0,q.x))
    sweep(P,pr,pts,up,"stone_trim",wearp=[.4,.4,.4,.4,.2,.5,.3,.5,.2])
@kit
def arco_rotto(P): arco(P,broken=.42)
def cornice(P,w,z,y,mat="stone_trim",d=1): sweep(P,[(0,-.16),(.10,-.12),(.14,-.02),(.26,.04),(.28,.16),(0,.20)],[(-w/2*d,y,z),(w/2*d,y,z)],(0,0,1),mat,g=.3)
def jag(x,a,s): return a*(.6*abs(nz((x*.9,s,0),1.))+.5*(math.floor((x*1.3+s)%1*3)/3))*1.6
@kit
def parete(P,w=6.,h=11.,t=.9,broken=0.,seed=1.):
    nx,nzv=max(4,int(w*2.2)),max(4,int(h*1.6)); v=[];f=[]
    H=lambda x:h-(broken*(.35+.65*abs(math.sin(x*1.1+seed)))+jag(x,broken*.45,seed) if broken else 0)
    for s,y in((0,-t/2),(1,t/2)):
        for i in range(nx+1):
            x=-w/2+w*i/nx
            for j in range(nzv+1): v.append((x,y+.03*nz((x,y,j*.6),.5,seed),H(round(x*2)/2 if broken else x)*j/nzv))
    q=(nx+1)*(nzv+1)
    for s in(0,1):
        for i in range(nx):
            for j in range(nzv): a=s*q+i*(nzv+1)+j; r=[a,a+nzv+1,a+nzv+2,a+1]; f.append(r if s==0 else r[::-1])
    for i in range(nx): a=i*(nzv+1)+nzv; f.append([a,a+nzv+1,q+a+nzv+1,q+a])
    for i,fl in((0,1),(nx,0)):
        for j in range(nzv): a=i*(nzv+1)+j; r=[a,a+1,q+a+1,q+a]; f.append(r[::-1] if not fl else r) if False else f.append(r if fl==0 else r[::-1])
    addf(P,v,f,"stone_wall"); 
    for y,d in((-t/2,1),(t/2,-1)): cornice(P,w,.45,y,d=d)
    if not broken:
        for y,d in((-t/2,1),(t/2,-1)): cornice(P,w,h-.2,y,d=d)
@kit
def parete_rotta(P): parete(P,6.,7.5,.9,4.6,2.3)
@kit
def parete_rotta2(P): parete(P,6.,10.,.9,3.6,7.9)
def tracery(P,w,z0,h0,h1,y=0.,r=.075):
    o=ogive(w,h0,h1,14,z0); t=lambda p,q=r:tube(P,[Vector((x,y,z)) for x,z in p],q,"stone_trim",W,n=8,wear=.3)
    t([(x*.97,z) for x,z in o],r*1.2)
    for s in(-1,1):
        q=ogive(w/2-.02,h0-.5,h0+w*.32,10,z0); t([(x+s*w/4,z) for x,z in q])
    c=(0,h0+(h1-h0)*.46); R=w*.215
    t([(c[0]+math.cos(a)*R,c[1]+math.sin(a)*R) for a in np.linspace(0,2*pi,29)])
    for k in range(6): a=k/6*2*pi+pi/6; t([(c[0]+math.cos(a)*R*.55+math.cos(b)*R*.40,c[1]+math.sin(a)*R*.55+math.sin(b)*R*.40) for b in np.linspace(0,2*pi,13)],r*.45)
    for z in np.arange(z0+.9,h0,1.0): t([(-w/2,z),(w/2,z)],r*.28)
def glass(P,o,y,mat="glass",center=None,sc=.34,miss=0.,seed=3):
    """Vetro triangolato a ventaglio su griglia; 'miss' = frammenti mancanti."""
    xs=[p[0] for p in o]; zs=[p[1] for p in o]; r=random.Random(seed); v=[];f=[];uv=[]
    def inside(x,z):
        c=False; n=len(o); j=n-1
        for i in range(n):
            if (o[i][1]>z)!=(o[j][1]>z) and x<(o[j][0]-o[i][0])*(z-o[i][1])/(o[j][1]-o[i][1]+1e-9)+o[i][0]: c=not c
            j=i
        return c
    d=.16; x=min(xs)
    while x<max(xs):
        z=min(zs)
        while z<max(zs):
            if inside(x+d/2,z+d/2) and nz((x,z,seed),.7)+.5>miss*1.0+.02*r.random(): k=len(v); v+=[(x,y,z),(x+d,y,z),(x+d,y,z+d),(x,y,z+d)]; f.append([k,k+1,k+2,k+3])
            z+=d
        x+=d
    for q in f: uv.append([(v[i][0]*sc+.5,(v[i][2]-(center or 0))*sc+.5) for i in q])
    P.add(v,f,uv,[{W:1.}]*len(v),[0]*len(v),[.5]*len(v),mat)
@kit
def parete_finestra(P,w=6.,h=11.,t=.9,miss=.42,seed=3):
    ww,z0,h0,h1=2.7,2.4,6.6,9.2; inn=ogive(ww,h0,h1,14,z0); out=rect_for(inn,w,h,z0); opening(P,inn,out,-t/2,t/2,"stone_wall"); nx=6
    block(P,(0,0,z0/2),(w,t,z0),"stone_wall",r=.005,sub=.8)
    for y in(-t/2,t/2): sweep(P,[(a*.7,b*.7) for a,b in MOLD],[Vector((x*1.06,y,z)) for x,z in inn[1:-1]],lambda i,y=y:Vector((0,math.copysign(1,y),0)),"stone_trim",g=.3)
    block(P,(0,0,z0+.02),(ww+.5,t+.36,.20),"stone_trim",r=.03); tracery(P,ww,z0,h0,h1); glass(P,inn,.02,center=(z0+h1)/2,sc=.15,miss=miss,seed=seed)
    for y,d in((-t/2,1),(t/2,-1)): cornice(P,w,.45,y,d=d); cornice(P,w,h-.2,y,d=d)
@kit
def parete_finestra2(P): parete_finestra(P,miss=.75,seed=8)
@kit
def rosone(P): # facciata di fondo con rosone, larga 14
    w,h,t=14.,16.,1.1; R=3.3; cz=10.6; n=48; v=[];f=[]
    inn=[(math.sin(a)*R,cz-math.cos(a)*R) for a in np.linspace(0,2*pi,n+1)]; out=[]
    for x,z in inn: k=min((w/2)/max(abs(x),1e-6),((h-cz) if z>cz else (cz-6.4))/max(abs(z-cz),1e-6)); out.append((x*k,cz+(z-cz)*k))
    opening(P,inn[::-1],out[::-1],-t/2,t/2,"stone_wall"); T=lambda p,r:tube(P,[Vector((x,0,z)) for x,z in p],r,"stone_trim",W,n=8,wear=.3)
    for q,r in((3.3,.20),(2.2,.09),(1.0,.12)): T([(math.sin(a)*q,cz-math.cos(a)*q) for a in np.linspace(0,2*pi,49)],r)
    for k in range(12):
        a=k/12*2*pi; T([(math.sin(a)*1.,cz-math.cos(a)*1.),(math.sin(a)*3.3,cz-math.cos(a)*3.3)],.075); b=a+pi/12; c=(math.sin(b)*2.72,cz-math.cos(b)*2.72); T([(c[0]+math.cos(e)*.42,c[1]+math.sin(e)*.42) for e in np.linspace(0,2*pi,15)],.055)
    glass(P,inn[:-1],.02,center=cz,sc=.145,miss=.30,seed=5)
    o=ogive(4.2,3.4,5.7,14,0.); out=rect_for(o,w,6.4); opening(P,o,out,-t/2,t/2,"stone_wall")
    for y in(-t/2,t/2): 
        for q in range(3): sweep(P,[(a*(1-.12*q),b) for a,b in MOLD],[Vector((x*(1.05+.13*q),y+math.copysign(.02+.10*(2-q),y),z*(1+.035*q))) for x,z in o],lambda i,y=y:Vector((0,math.copysign(1,y),0)),"stone_trim",g=.3)
    for y,d in((-t/2,1),(t/2,-1)): cornice(P,w,6.4,y,d=d); cornice(P,w,h-.2,y,d=d)
@kit
def portale(P): # portale d'ingresso, larghezza 14, vano 4.2 x 6.6
    w,h,t=14.,13.,1.4; o=ogive(4.2,4.0,6.7,16,0.); opening(P,o,rect_for(o,w,h),-t/2,t/2,"stone_wall")
    for y in(-t/2,t/2):
        for q in range(4): sweep(P,[(a*(1-.10*q),b*1.2) for a,b in MOLD],[Vector((x*(1.05+.14*q),y+math.copysign(.02+.13*(3-q),y),z*(1+.035*q))) for x,z in o],lambda i,y=y:Vector((0,math.copysign(1,y),0)),"stone_trim",g=.3)
    for y,d in((-t/2,1),(t/2,-1)): cornice(P,w,.45,y,d=d); cornice(P,w,8.6,y,d=d); cornice(P,w,h-.2,y,d=d)
    for x in np.linspace(-6,6,9): # galleria cieca
        for y in(-t/2-.04,t/2+.04): q=ogive(1.05,10.6,11.6,8,9.0); tube(P,[Vector((x+a,y,b)) for a,b in q],.085,"stone_trim",W,n=8,wear=.3)
    sweep(P,[(-.5,0),(-.5,.25),(.5,.25),(.5,0)],[(-w/2-.1,0,h),(0,0,h+4.2),(w/2+.1,0,h)],(0,1,0) if False else (lambda i:Vector((0,0,1))),"stone_trim",g=.3)
    addf(P,[(-w/2,-t/2,h),(w/2,-t/2,h),(0,-t/2,h+4.1),(-w/2,t/2,h),(w/2,t/2,h),(0,t/2,h+4.1)],[[0,1,2],[4,3,5]],"stone_wall")
@kit
def porta_mura(P): # varco nelle mura: 6.4 x 9, vano 4.2 x 6.7
    w,h,t=6.4,9.2,1.3; o=ogive(4.2,4.0,6.7,16,0.); opening(P,o,rect_for(o,w,h),-t/2,t/2,"stone_wall")
    for y in(-t/2,t/2):
        for q in range(2): sweep(P,[(a*(1-.10*q),b*1.2) for a,b in MOLD],[Vector((x*(1.05+.13*q),y+math.copysign(.02+.13*(1-q),y),z*(1+.035*q))) for x,z in o],lambda i,y=y:Vector((0,math.copysign(1,y),0)),"stone_trim",g=.3)
    for y,d in((-t/2,1),(t/2,-1)): cornice(P,w,h-.2,y,d=d)
    for k in range(4): block(P,(-w/2+.8+k*1.6,-.1,h+.45),(.95,.8,1.0),"stone_wall",r=.05,sub=.5,amp=.03)
@kit
def contrafforte(P):
    for z,d,hh in((0,2.0,4.5),(4.5,1.5,3.6),(8.1,1.0,2.6)):
        block(P,(0,-d/2,z+hh/2),(1.1,d,hh),"stone_wall",r=.02,sub=.7,amp=.015); addf(P,[(-.6,-d-.08,z+hh),(.6,-d-.08,z+hh),(.6,0,z+hh+.62),(-.6,0,z+hh+.62),(-.6,-d-.08,z+hh-.14),(.6,-d-.08,z+hh-.14),(-.6,0,z+hh-.14),(.6,0,z+hh-.14)],[[0,1,2,3],[4,5,1,0],[6,4,0,3],[5,7,2,1]],"stone_trim",.4)
    lathe(P,[(.42,10.6),(.42,11.6),(.52,11.7),(.0005,14.)],(0,-.5,0),(0,0,1),W,"stone_trim",n=4,ref=(1,1,0),wear=.3)
@kit
def muro_merlato(P,w=6.,h=5.):
    parete(P,w,h,1.1); 
    for k in range(3): block(P,(-w/2+1.0+k*2.,-.22,h+.45),(1.15,.62,1.0),"stone_wall",r=.05,sub=.5,amp=.03); block(P,(-w/2+1.0+k*2.,-.22,h+1.0),(1.30,.76,.16),"stone_trim",r=.04)
@kit
def torre(P):
    lathe(P,[(2.5,0),(2.45,.5),(2.3,.6)]+[(2.3,z) for z in np.linspace(1,8.6,12)]+[(2.35,8.7),(2.62,9.1),(2.62,9.5),(2.3,9.5),(2.3,9.2),(.01,9.2)],(0,0,0),(0,0,1),W,"stone_wall",n=36,wearf=lambda q:.1,uvs=1.)
    for k in range(10): a=k/10*2*pi; block(P,(math.cos(a)*2.42,math.sin(a)*2.42,9.95),(.5,.85,.95),"stone_wall",rot=(0,0,a),r=.04,sub=.5,amp=.02)
@kit
def cancello(P): # portone in legno a due ante (vano 4.2 x 6.7): anta sinistra, perno a x=0
    o=ogive(4.1,4.0,6.6,16,0.); L=[(x+2.05,z) for x,z in o if x<=.001]; 
    for k in range(7):
        x0,x1=k*2.05/7,(k+1)*2.05/7; top=lambda x:max(z for a,z in zip(np.linspace(0,2.05,60),np.interp(np.linspace(0,2.05,60),[p[0] for p in L[1:]],[p[1] for p in L[1:]])) if a<=x+.03)
        z0,z1=top(x0),top(x1); v=[(x0+.008,-.07,0),(x1-.008,-.07,0),(x1-.008,-.07,z1),(x0+.008,-.07,z0),(x0+.008,.07,0),(x1-.008,.07,0),(x1-.008,.07,z1),(x0+.008,.07,z0)]; addf(P,v,[[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7]],"wood",.1)
    for z in(.6,2.2,3.8): 
        for y in(-.09,.09): block(P,(1.0,y,z),(2.0,.035,.17),"iron",r=.008)
        for x in np.linspace(.12,1.9,8):
            for y in(-.11,.11): F.rivet(P,(x,y,z),(0,math.copysign(1,y),0),.032,W,"iron")
    tube(P,[(1.82+.12*math.cos(a),-.14,1.35+.12*math.sin(a)) for a in np.linspace(0,2*pi,15)[:-1]],.016,"iron",W,closed=True)
@kit
def scala(P): # 6 gradini, larga 7, alzata .1667, pedata .36 — sale verso +Y
    for k in range(6):
        for q in range(4): x=-3.5+7*(q+.5)/4+(.3*(k%2)-.15); w=7/4-.012; x0,x1=max(-3.5,x-w/2),min(3.5,x+w/2); block(P,((x0+x1)/2,k*.36+.24,(k+1)*.16667-.17),(x1-x0,.52,.34),"stone_floor",r=.028,sub=.3,amp=.022)
    for s in(-1,1): 
        v=[(s*3.45,-.2,-.3),(s*3.95,-.2,-.3),(s*3.95,2.25,1.35),(s*3.45,2.25,1.35),(s*3.45,-.2,-1.),(s*3.95,-.2,-1.),(s*3.95,2.25,-.6),(s*3.45,2.25,-.6)]; v=[(a,b,c+.42) for a,b,c in v]; f=[[0,1,2,3],[4,0,3,7],[1,5,6,2],[4,5,1,0],[3,2,6,7]]; addf(P,v,f if s>0 else [x[::-1] for x in f],"stone_trim",.3)
@kit
def pavimento(P): # lastricato 6x6 con lastre sconnesse
    r=random.Random(4); y=-3.
    for a in range(6):
        x=-3.; h=1.
        while x<2.99:
            w=min(r.choice((.8,1.,1.2,1.5)),3-x); w=3-x if 3-x-w<.4 else w; dz=r.gauss(0,.010); block(P,(x+w/2,y+h/2,-.09+dz),(w-.016,h-.016,.2),"stone_floor",rot=(r.gauss(0,.006),r.gauss(0,.006),0),r=.016,sub=.5,amp=.010); x+=w
        y+=h
def rubble(P,n,R,seed,mat="stone_wall",big=1.):
    r=random.Random(seed); random.seed(seed)
    for k in range(n):
        q=R*r.random()**.6; a=r.random()*6.28; s=r.uniform(.18,.62)*big*(1.25-q/R*.7); z=max(0,(1-q/R))*R*.33*r.random()+s*.22; block(P,(math.cos(a)*q,math.sin(a)*q,z),(s*r.uniform(.8,1.7),s,s*r.uniform(.5,.9)),mat if r.random()<.6 else "stone_trim",rot=(r.uniform(-.6,.6),r.uniform(-.6,.6),r.random()*6.28),r=.04*big,sub=.2*big,amp=.045*big)
@kit
def macerie_a(P): rubble(P,30,1.9,1)
@kit
def macerie_b(P): rubble(P,16,1.1,2,big=.75)
@kit
def macerie_c(P): rubble(P,40,3.0,3,big=1.35)
# ---------------------------------------------------------------- cimitero e arredi
@kit
def lapide_a(P):
    o=ogive(.72,.75,1.12,8); n=len(o); v=[(x,y,z-.15) for y in(-.08,.08) for x,z in o]; v=[(x+.015*nz((x,y,z),4),y+.012*nz((x,y,z),3,4),z) for x,y,z in v]; f=[list(range(n)),[n+i for i in range(n)][::-1]]+[[i+1,i,n+i,n+i+1] for i in range(n-1)]; addf(P,v,f,"stone_trim",.3); tube(P,[(x*.80,-.085,z*.93-.13) for x,z in o],.018,"stone_trim",W,n=6,wear=.4); block(P,(0,0,-.02),(.95,.42,.22),"stone_trim",r=.03,sub=.3,amp=.02)
    for z in(.35,.45,.55): block(P,(.02,-.085,z),(.40,.012,.022),"stone_trim",r=.004)
@kit
def lapide_b(P): # croce celtica
    block(P,(0,0,.12),(.85,.55,.34),"stone_trim",r=.04,sub=.3,amp=.02); block(P,(0,0,.95),(.24,.18,1.5),"stone_trim",r=.03,sub=.25,amp=.012,taper=.15); block(P,(0,0,1.32),(.86,.17,.21),"stone_trim",r=.03,sub=.2,amp=.012); tube(P,[(math.cos(a)*.29,0,1.32+math.sin(a)*.29) for a in np.linspace(0,2*pi,25)[:-1]],.052,"stone_trim",W,closed=True,n=8,wear=.4); lathe(P,[(.09,0),(.08,.03),(.0005,.05)],(0,-.09,1.32),(0,-1,0),W,"stone_trim",n=12)
@kit
def lapide_c(P): block(P,(0,0,.32),(.62,.15,.95),"stone_trim",rot=(-.16,.09,0),r=.035,sub=.16,amp=.035); block(P,(.05,-.55,.03),(.75,1.5,.14),"stone_trim",r=.03,sub=.3,amp=.03)
@kit
def sarcofago(P):
    block(P,(0,0,.12),(1.35,2.6,.24),"stone_trim",r=.03,sub=.4,amp=.015); block(P,(0,0,.60),(1.1,2.35,.75),"stone_trim",r=.03,sub=.4,amp=.012); block(P,(.10,.06,1.06),(1.28,2.55,.20),"stone_trim",rot=(0,.02,.05),r=.05,sub=.3,amp=.02); block(P,(.10,.06,1.20),(.9,2.1,.14),"stone_trim",rot=(0,.02,.05),r=.06,sub=.3,amp=.02)
    for s in(-1,1):
        for y in np.linspace(-.85,.85,4): q=ogive(.36,.62,.84,6,.32); tube(P,[(s*.555,y+a,b) for a,b in q],.022,"stone_trim",W,n=6,wear=.4)
@kit
def inferriata(P):
    for k in range(13): x=-1.5+3*k/12; tube(P,[(x,0,0),(x,0,1.35)],.013,"iron",W,n=6); lathe(P,[(.012,0),(.032,.05),(.0005,.17)],(x,0,1.35),(0,0,1),W,"iron",n=4,wear=.6)
    for z in(.25,1.15): block(P,(0,0,z),(3.,.035,.045),"iron",r=.006)
    for x in(-1.5,): block(P,(x,0,.8),(.09,.09,1.7),"iron",r=.01); lathe(P,[(.05,0),(.075,.06),(.04,.13),(.0005,.24)],(x,0,1.65),(0,0,1),W,"iron",n=10)
def flame_bowl(P,z,r): lathe(P,[(.03,z-.16),(r*.55,z-.14),(r*.92,z-.05),(r,z+.05),(r*.96,z+.05),(r*.80,z-.03),(.001,z-.05)],(0,0,0),(0,0,1),W,"iron",n=20,wear=.4); [block(P,(math.cos(k*2.4)*r*.42*(k%3)/2,math.sin(k*2.4)*r*.42*(k%3)/2,z+.0),(.12,.09,.08),"coal",rot=(k,k*2,k*3),r=.02) for k in range(9)]
@kit
def braciere(P):
    flame_bowl(P,1.12,.36)
    for k in range(3): a=k/3*2*pi; d=Vector((math.cos(a),math.sin(a),0)); tube(P,[d*q+Vector((0,0,z)) for q,z in((.30,1.12),(.22,.95),(.10,.62),(.16,.3),(.36,0.02))],.020,"iron",W,n=8); tube(P,[d*.35+Vector((0,0,1.14)),d*.42+Vector((0,0,1.30)),d*.39+Vector((0,0,1.42))],[.016,.012,.002],"iron",W,n=6)
    tube(P,[(math.cos(a)*.145,math.sin(a)*.145,.45) for a in np.linspace(0,2*pi,17)[:-1]],.012,"iron",W,closed=True)
@kit
def torcia(P): tube(P,[(0,0,0),(0,-.16,.04),(0,-.24,.20),(0,-.24,.34)],.016,"iron",W,n=8); block(P,(0,-.01,0),(.12,.03,.34),"iron",r=.01); lathe(P,[(.02,.30),(.06,.36),(.085,.50),(.07,.50),(.03,.42),(.0005,.42)],(0,-.24,0),(0,0,1),W,"iron",n=12); tube(P,[(0,-.24,.2),(0,-.24,.52)],[.03,.045],"wood",W,n=8)
@kit
def candele(P):
    r=random.Random(2)
    for k in range(11): q=.34*r.random()**.6; a=r.random()*6.28; h=r.uniform(.05,.30); x,y=math.cos(a)*q,math.sin(a)*q; R=r.uniform(.022,.04); lathe(P,[(R*1.7,0),(R*1.3,.012),(R,.03),(R*.97,h-.01),(R*.7,h),(.004,h-.008),(.003,h+.02),(.0004,h+.022)],(x,y,0),(0,0,1),W,"wax",n=10,wear=0)
@kit
def lampadario(P):
    for q,rr in((1.15,.035),(.55,.025)): tube(P,[(math.cos(a)*q,math.sin(a)*q,0) for a in np.linspace(0,2*pi,41)[:-1]],rr,"iron",W,closed=True)
    for k in range(4): a=k/4*2*pi; d=Vector((math.cos(a),math.sin(a),0)); tube(P,[d*-1.15 if k<0 else d*0,d*1.15],.022,"iron",W); tube(P,[d*1.15,d*.1+Vector((0,0,1.5))],.010,"iron",W)
    for k in range(12): a=k/12*2*pi; o=(math.cos(a)*1.15,math.sin(a)*1.15,.03); lathe(P,[(.07,0),(.075,.02),(.03,.025),(.027,.16),(.0005,.17)],o,(0,0,1),W,"wax" if k%3 else "iron",n=8)
    for k in range(30): z=1.5+k*.11; e=(.022,0,0) if k%2 else (0,.022,0); tube(P,[(e[0]*math.cos(t),e[1]*math.cos(t),z+.075*math.sin(t)) for t in np.linspace(0,2*pi,9)[:-1]],.010,"iron",W,closed=True,n=5)
@kit
def panca(P):
    r=random.Random(3); block(P,(0,0,.46),(2.6,.42,.06),"wood",r=.012); block(P,(0,.24,.85),(2.6,.05,.42),"wood",rot=(-.12,0,0),r=.012)
    for s in(-1,0,1): block(P,(s*1.24,.04,.48),(.07,.56,.96),"wood",r=.02)
@kit
def panca_rotta(P): block(P,(-.3,0,.26),(1.9,.42,.06),"wood",rot=(0,.24,.1),r=.012); block(P,(-1.2,.04,.48),(.07,.56,.96),"wood",r=.02); block(P,(.3,.35,.08),(2.1,.05,.40),"wood",rot=(1.4,.05,.3),r=.012); block(P,(1.1,-.3,.06),(.07,.56,.8),"wood",rot=(1.5,0,.6),r=.02)
@kit
def falo(P):
    r=random.Random(5); random.seed(5); n=30; v=[(0,0,.24)];f=[]
    for k in range(1,8):
        for q in range(n): a=q/n*2*pi; R=.13*k; v.append((math.cos(a)*R,math.sin(a)*R,.24*max(0,1-(k/7.)**1.4)+.03*nz((math.cos(a)*R*3,math.sin(a)*R*3,1),2)-.01))
    f=[[0,1+q,1+(q+1)%n] for q in range(n)]+[[1+(k-1)*n+q,1+k*n+q,1+k*n+(q+1)%n,1+(k-1)*n+(q+1)%n] for k in range(1,7) for q in range(n)]; addf(P,v,f,"ash",0,.5)
    for k in range(26):
        a=r.random()*6.28; q=r.uniform(.12,.62); L=r.uniform(.12,.26); c=Vector((math.cos(a)*q,math.sin(a)*q,.25*(1-q/.9)+.03)); d=Vector((r.gauss(0,1),r.gauss(0,1),r.gauss(0,.35))).normalized(); tube(P,[c-d*L,c-d*L*.86,c-d*L*.6,c+d*L*.6,c+d*L*.86,c+d*L],[.020,.026,.013,.012,.024,.018],"bone",W,n=7,wear=.3)
    for k,(a,q) in enumerate(((.6,.42),(2.5,.5),(4.4,.36))): # teschi
        c=Vector((math.cos(a)*q,math.sin(a)*q,.20)); lathe(P,[(.0005,-.075),(.045,-.068),(.052,-.04),(.066,-.01),(.078,.03),(.070,.065),(.04,.088),(.0005,.095)],c,(.2*k-.2,-.3,1),W,"bone",n=16,squash=(.85,1.05)); d=Vector((math.cos(a),math.sin(a),0)); s=d.cross(Vector((0,0,1)))
        for e in(-1,1): lathe(P,[(.017,0),(.012,.004),(.0005,.004)],c+d*.066+s*e*.026+Vector((0,0,.012)),d,W,"void",n=8)
    # spada a spirale
    z=np.linspace(.12,1.22,70); tube(P,[(math.sin(q*13)*.030*(1-.2*q),math.cos(q*13)*.030*(1-.2*q),q) for q in z],np.array([.013+.004*sm(1.2,.3,q) for q in z]),"iron_hot",W,n=6,wear=.6); tube(P,[(math.sin(q*13+pi)*.030,math.cos(q*13+pi)*.030,q) for q in z],np.array([.012+.004*sm(1.2,.3,q) for q in z]),"iron_hot",W,n=6,wear=.6)
    tube(P,[(-.17,0,1.22),(-.09,0,1.235),(0,0,1.23),(.09,0,1.235),(.17,0,1.22)],[.012,.016,.022,.016,.012],"iron",W,n=8); tube(P,[(0,0,1.23),(0,0,1.44)],.016,"leather",W,n=8); lathe(P,[(.0005,-.03),(.028,0),(.0005,.03)],(0,0,1.46),(0,0,1),W,"iron",n=10)
@kit
def trono(P):
    block(P,(0,0,.18),(4.2,3.2,.36),"stone_trim",r=.04,sub=.6,amp=.02); block(P,(0,.15,.52),(3.2,2.4,.34),"stone_trim",r=.04,sub=.6,amp=.02); block(P,(0,.3,1.05),(1.5,1.3,.75),"stone_trim",r=.05,sub=.4,amp=.015)
    for s in(-1,1): block(P,(s*.88,.2,1.45),(.32,1.4,1.5),"stone_trim",r=.05,sub=.4,amp=.015); lathe(P,[(.19,0),(.2,.06),(.12,.14),(.0005,.26)],(s*.88,-.38,2.2),(0,0,1),W,"stone_trim",n=12); lathe(P,[(.26,.6),(.24,4.4),(.32,4.5),(.0005,5.8)],(s*1.02,.95,0),(0,0,1),W,"stone_trim",n=8)
    o=ogive(1.75,3.2,4.9,10,.7); n=len(o); v=[(x,y,z) for y in(.82,1.10) for x,z in o]; addf(P,v,[list(range(n)),[n+i for i in range(n)][::-1]]+[[i+1,i,n+i,n+i+1] for i in range(n-1)],"stone_trim",.2)
    for q in(.94,.72): tube(P,[(x*q,.80,z*(.96 if q<.9 else 1.)) for x,z in o],.05,"stone_trim",W,n=8,wear=.4)
    for k in range(9): a=(k/8-.5)*2.; b=Vector((math.sin(a)*.8,.95,4.2+math.cos(a)*.5)); d=Vector((math.sin(a)*.8,0,1)).normalized(); tube(P,[b+d*(1.5-.5*abs(a))*t for t in(0,.5,.8,1)],[.05,.035,.02,.001],"iron",W,n=6)
@kit
def altare(P): block(P,(0,0,.12),(3.4,1.9,.24),"stone_trim",r=.03,sub=.5,amp=.015); block(P,(0,0,.65),(2.5,1.0,.86),"stone_trim",r=.03,sub=.4,amp=.01); block(P,(0,0,1.14),(2.8,1.25,.16),"stone_trim",r=.04,sub=.4,amp=.012)
@kit
def stendardo(P): # 1.6 x 5, appeso a z=0
    nu,nv=17,40; G=np.zeros((nu,nv,3)); B=np.zeros((nu,nv))
    for i in range(nu):
        for j in range(nv): u,v=i/(nu-1),j/(nv-1); G[i,j]=((u-.5)*1.6,.06*math.sin(u*9+v*3)*(.3+v)+.02*math.sin(u*23),-v*5.); B[i,j]=min(1,min((1-v)*3.2,min(u,1-u)*7+.18))
    F.grid(P,G,W,"cloth_banner",0,wear=0,b=B,double=False); tube(P,[(-.95,0,.02),(.95,0,.02)],.030,"iron",W,n=8)
@kit
def statua(P):
    import characters as C, anim, clips
    b=F.build; F.build=lambda *a,**k:b(*a[:4],False); arm,o=C.knight(); F.build=b; rig=anim.Rig(arm); K=clips.K0; c=anim.Clip("s",1.).pose(dict(K,gnd=(0,),pel=(0,-.03,0),pr=(0,0,0),sp=(10,0,0),hd=(26,0,0),look=(.3,),hr=(-.30,-.40,.50),tip=(0,-1,-.17),edge=(0,-.2,1),fl=(-.12,0,.04),fr=(.12,0,-.02),al=(14,0),ar=(14,0),gap=(.12,)))
    for bn,(q,l) in rig.solve(c.sampler()(0)).items(): pb=arm.pose.bones[bn]; pb.rotation_mode="QUATERNION"; pb.rotation_quaternion=q; pb.location=l or (0,0,0)
    bpy.context.view_layer.update(); d=o.modifiers.new("d","DECIMATE"); d.ratio=.30; ev=o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me=ev.to_mesh(); k=1.55; addf(P,[Vector(v.co)*k+Vector((0,0,1.35)) for v in me.vertices],[list(p.vertices) for p in me.polygons],"stone_trim",.12,.5); m=arm.pose.bones["grip_r"].matrix.copy(); Q=Part()
    import weapons as WP; WP.blade(Q,.10,.92,.034,.026,.010,"stone_trim",.62); WP.guard(Q,.098,.13,"stone_trim",.0,r=.014,ball=.018); WP.grip(Q,-.12,.09,.018,"stone_trim"); WP.pommel(Q,-.14,.032,"stone_trim"); Y=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1))); addf(P,[(m@Y@Vector(v))*k+Vector((0,0,1.35)) for v in Q.v],Q.f,"stone_trim",.2,.5)
    for x in [o,arm]: bpy.data.objects.remove(x)
    block(P,(0,0,.14),(1.9,1.9,.28),"stone_trim",r=.04,sub=.4,amp=.015); block(P,(0,0,.74),(1.5,1.5,.95),"stone_trim",r=.03,sub=.4,amp=.012); block(P,(0,0,1.28),(1.75,1.75,.16),"stone_trim",r=.04,sub=.4,amp=.01)
# ---------------------------------------------------------------- natura
def tree(P,seed,H=7.5):
    r=random.Random(seed)
    def br(p,d,L,R,lv):
        n=8 if lv<2 else 5; pts=[p]; rr=[R]; q=Vector(p); dd=Vector(d).normalized(); kids=[]
        for k in range(1,n+1):
            t=k/n; dd=(dd+Vector((r.gauss(0,1),r.gauss(0,1),r.gauss(0,.8)))*(.16+.05*lv)+Vector((0,0,.05 if lv<2 else -.02))).normalized(); q=q+dd*L/n; pts.append(q.copy()); rr.append(max(.004,R*(1-.62*t) if lv<3 else R*(1-.95*t)))
            if lv<4 and t>(.38 if lv==0 else .22) and r.random()<(.85 if lv<2 else .62): kids.append((q.copy(),dd.copy(),t))
        if lv==0: rr[0]*=1.75; rr[1]*=1.15
        tube(P,pts,np.array(rr),"bark",W,n=(14,9,6,4,3)[lv],wear=.1,uvs=1.)
        for c,e,t in kids:
            for _ in range(1 if lv else 2): a=r.random()*6.28; o=e.orthogonal().normalized(); o=Matrix.Rotation(a,3,e)@o; br(c,e*.55+o*r.uniform(.6,1.0)+Vector((0,0,.12)),L*r.uniform(.42,.66),max(.006,R*(1-.62*t)*r.uniform(.45,.66)),lv+1)
    br(Vector((0,0,-.3)),Vector((r.gauss(0,.1),r.gauss(0,.1),1)),H*.72,.30,0)
    for k in range(6): a=k/6*6.28+r.random(); d=Vector((math.cos(a),math.sin(a),0)); tube(P,[Vector((0,0,.42))+d*.12,d*.42+Vector((0,0,.16)),d*.85+Vector((0,0,.02)),d*1.35+Vector((0,0,-.12))],[.16,.12,.07,.02],"bark",W,n=8,wear=.1)
@kit
def albero_a(P): tree(P,11)
@kit
def albero_b(P): tree(P,27,6.2)
def rock(P,s,seed,sub=4,sq=(1,1,1)):
    import bmesh; bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=sub,radius=1); v=[]
    for q in bm.verts:
        p=q.co.normalized(); d=1+.55*nz(p,1.1,seed)+.28*abs(nz(p,2.6,seed+4))+.10*nz(p,7,seed+8); c=max(abs(p.x),abs(p.y),abs(p.z))**-.35; e=p*d*c; h=Vector((nz(p,1.7,seed+20),nz(p,1.7,seed+30),nz(p,1.7,seed+40))).normalized(); k=e.dot(h); e=e-h*max(0,k-.72)*.8; v.append(Vector((e.x*s*sq[0],e.y*s*sq[1],e.z*s*sq[2])))
    addf(P,v,[[x.index for x in f.verts] for f in bm.faces],"rock",.0); bm.free()
@kit
def roccia_a(P): rock(P,.8,3,4,(1.2,1,.7))
@kit
def roccia_b(P): rock(P,1.7,14,4,(1,.9,1.1))
@kit
def guglia(P): rock(P,5.,33,5,(.8,.8,2.4))
@kit
def castello(P): # sagoma lontana
    r=random.Random(8)
    for k in range(34):
        x=r.gauss(0,26); y=r.uniform(-9,9); h=r.uniform(16,46)*(1.25-abs(x)/70); w=r.uniform(2.2,5.5); q=8 if r.random()<.5 else 4; lathe(P,[(w,-40),(w*.94,h*.7),(w*1.12,h*.72),(w*1.12,h*.75),(w*.8,h*.76),(w*.76,h),(w*.95,h+.5),(.01,h+w*r.uniform(2.6,4.6))],(x,y,0),(0,0,1),W,"stone_far",n=q,ref=(1,1,0),wear=0,uvs=.2)
    for k in range(9): x=-32+k*8; block(P,(x,0,-4),(9,7,28+r.uniform(-6,10)),"stone_far",r=.1)
# ---------------------------------------------------------------- terreno
def terreno_h(x,y):
    """x = X Godot, y = -Z Godot. Ritorna (quota, distanza dal bordo calpestabile)."""
    def rect(a,b,c,d): return math.hypot(max(a-x,0,x-b),max(c-y,0,y-d)) if not(a<x<b and c<y<d) else -min(x-a,b-x,y-c,d-y)
    PATH=[(-17,2,0.),(-26,9,.5),(-29.5,19,1.6),(-29,31,2.9),(-27,42,3.9),(-22,48.5,4.),(-15,49.5,4.)]
    d=rect(-20,20,-19,20); h=0.; bd,bh=9e9,0
    for (x0,y0,h0),(x1,y1,h1) in zip(PATH,PATH[1:]):
        t=max(0,min(1,((x-x0)*(x1-x0)+(y-y0)*(y1-y0))/((x1-x0)**2+(y1-y0)**2))); q=math.hypot(x-x0-t*(x1-x0),y-y0-t*(y1-y0))-3.1
        if q<bd: bd,bh=q,h0+(h1-h0)*t
    dr=rect(-4.6,4.6,18,31); up=min(rect(-20,20,30.2,64),rect(-14,14,60,112),math.hypot(x,y-131)-21.5)
    c=[(d,0.),(bd,bh),(up,3.9),(dr,max(0.,min(3.9,(y-21.2)/8.64*4-.35)))]; m=min(q for q,_ in c); ws=[(math.exp(-max(q-m,0)*1.5)*(1 if q<.6 or q==m else .3),z) for q,z in c]
    ins=[(q,z) for q,z in c if q<=0]
    if ins: h=max(z for q,z in ins) if len(ins)>1 and not (d<=0 and bd<=0) else ins[0][1]
    else: s=sum(w for w,_ in ws); h=sum(w*z for w,z in ws)/s
    if d<=0 and bd<=0: h=bh if x<-20 else max(0,bh)*sm(-14,-20,x)
    return h,m
@kit
def terreno(P):
    x0,x1,y0,y1,s=-62,62,-52,176,.95; nx,ny=int((x1-x0)/s)+1,int((y1-y0)/s)+1; v=[];b=[]
    for j in range(ny):
        for i in range(nx):
            x,y=x0+i*s,y0+j*s; h,m=terreno_h(x,y); p=(x,y,0); n1=nz(p,.05,3); n2=nz(p,.16,9); n3=nz(p,.45,1)
            if m<=0: z=h+(.10*n2+.05*n3)*sm(0,-2.5,m)*(h<.3)+.04*n3*(h>=.3)*(y<50)*(x<-20)+ (.55*sm(-3.2,-.4,m)*max(0,n2+.25)); 
            else: z=h-34*(1-math.exp(-(m/9)**1.35))*(1+.25*n1)+ (2.2*n2+1.0*n3+3*abs(n1))*sm(0,5,m)+.55*sm(1.2,0,m)*max(0,n2+.25)
            v.append((x,y,z)); b.append(sm(-.6,1.6,m+n3*1.2))
    f=[[j*nx+i,j*nx+i+1,(j+1)*nx+i+1,(j+1)*nx+i] for j in range(ny-1) for i in range(nx-1)]; addf(P,v,f,"terrain",0,b)
@kit
def monti(P):
    n=150; v=[];b=[]
    for k in range(9):
        for i in range(n): a=i/n*2*pi; R=170+k*26; p=(math.cos(a)*3,math.sin(a)*3,k*.10); h=-55+ (math.sin(pi*min(1,k/6.))**1.2)*(62+70*nz(p,1.1,5)+46*abs(nz(p,3.1,8))+16*nz(p,9,2)); v.append((math.cos(a)*R,math.sin(a)*R,h)); b.append(1.)
    addf(P,v,[[k*n+i,(k+1)*n+i,(k+1)*n+(i+1)%n,k*n+(i+1)%n][::-1] for k in range(8) for i in range(n)],"rock_far",0,b)
if __name__=="__main__":
    from build_characters import export, OUT, SRC
    OUT=OUT.replace("models","env"); os.makedirs(OUT,exist_ok=True); g=sys.argv[1].split(","); mh.reset(); mats=lambda n:F.mats(n); x=0
    NOAO={"terreno","monti","castello","albero_a","albero_b","guglia"}; GRD={"pilastro","pilastro_rotto","parete","parete_rotta","parete_rotta2","parete_finestra","parete_finestra2","rosone","portale","contrafforte","muro_merlato","porta_mura","torre","statua","trono","altare","sarcofago","macerie_a","macerie_b","macerie_c","roccia_a","roccia_b","lapide_a","lapide_b","lapide_c","braciere","tronco_colonna"}
    for n in g:
        random.seed(hash(n)%1000 if False else sum(map(ord,n))); P=Part(); KIT[n](P); big=len(P.v); o=F.build(n,P,mats,None,n not in NOAO,ao_dist=(.6 if big>800 else .3),ao_rays=20,ground=n in GRD,smooth_angle=38); o.vertex_groups.clear(); bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); export(f"{OUT}/{n}.glb",True); o.location.x=x; x+=8 if n not in("terreno","monti","castello") else 200; print("OK",n,len(P.v),len(P.f),flush=True)
    bpy.ops.wm.save_as_mainfile(filepath=f"{SRC}/{sys.argv[2]}.blend",compress=True)
