"""Armi: lama lungo +Z di Blender (= +Y in Godot), filo lungo -Y (= +Z in Godot), origine nell'impugnatura."""
import math, random, sys
import numpy as np, bpy
from mathutils import Vector
import mh, forge as F
from forge import Part, grid, tube, lathe, rivet
gs=lambda x,s: math.exp(-(x/s)**2)
def sm(a,b,x): t=min(max((x-a)/(b-a),0),1); return t*t*(3-2*t)
W="g"
def blade(P,z0,L,w0,w1,t0,mat,fuller=.6,point=.16,nick=0,brk=None,wave=0,emb=None):
    nv=70; prof=[(-1,0),(-.80,.42),(-.42,1),(-.16,.98),(0,.60),(.16,.98),(.42,1),(.80,.42)]; prof+= [(1,0)]+[(-a,-b) for a,b in prof[1:]]
    nu=len(prof); Q=np.zeros((nu,nv,3)); G=np.zeros((nu,nv)); rng=np.random.default_rng(4)
    nk=rng.random((2,nv))
    for j in range(nv):
        v=j/(nv-1); z=z0+L*v; w=w0+(w1-w0)*v; tip=sm(1,1-point,v)**.75 if not brk else 1; w=max(w*tip,.0006); th=t0*(1-.45*v)*max(tip,.08); fd=1-sm(fuller-.06,fuller,v)
        for i,(a,b) in enumerate(prof):
            bb=b
            if abs(a)<.17: bb=b*(1 if fd<=0 else 1) if a else math.copysign(1.0-.45*fd,b if b else 1)
            y=a*w
            if abs(a)==1 and nick: y*=1-nick*(nk[0 if a>0 else 1,j]>.72)*nk[0 if a>0 else 1,j]
            if wave: y+=wave*math.sin(v*22)*w*.12
            zz=z+(brk*(a*.6+.25*math.sin(i*2.1)) if brk and j==nv-1 else 0); Q[i,j]=(bb*th,y,zz); G[i,j]=1. if abs(a)==1 else (.35 if abs(a)>.7 else 0)
    f=[];uv=[]
    for i in range(nu):
        for j in range(nv-1): i2=(i+1)%nu; f.append([i*nv+j,i2*nv+j,i2*nv+j+1,i*nv+j+1]); uv.append([(Q[a,1 if 0 else b,1]*1.,Q[a,b,2]) for a,b in((i,j),(i2,j),(i2,j+1),(i,j+1))])
    f.append([i*nv+nv-1 for i in range(nu)]); uv.append([(0,0)]*nu)
    f=[x[::-1] for x in f]; uv=[x[::-1] for x in uv]
    P.add(Q.reshape(-1,3),f,uv,[{W:1.}]*(nu*nv),G.ravel(),[.5]*(nu*nv),mat)
def grip(P,z0,z1,r,mat="leather"):
    n=int((z1-z0)/.0085); lathe(P,[(r*(1+.10*(k%2))*(1+.12*math.sin(k/n*math.pi)),z0+(z1-z0)*k/n) for k in range(n+1)],(0,0,0),(0,0,1),W,mat,n=14,ref=(1,0,0),squash=(.80,1.),wear=.1)
def guard(P,z,half,mat,droop=.02,r=.0095,ball=.013,flare=True):
    n=15; pts=[(0,(k/(n-1)*2-1)*half,z+droop*((k/(n-1)*2-1)**2)) for k in range(n)]; rr=[r*(.85+.55*abs(k/(n-1)*2-1)**2) if flare else r for k in range(n)]; tube(P,pts,np.array(rr),mat,W,n=8)
    for s in(-1,1): lathe(P,[(.0004,-ball),(ball*.75,-ball*.7),(ball,0),(ball*.75,ball*.7),(.0004,ball)],(0,s*(half+ball*.4),z+droop),(0,s,0),W,mat,n=12,wear=.7)
    lathe(P,[(r*1.1,-.012),(r*1.9,-.008),(r*1.9,.008),(r*1.0,.014)],(0,0,z),(0,0,1),W,mat,n=12,ref=(1,0,0),squash=(.75,1.4),wear=.6)
def pommel(P,z,r,mat):
    lathe(P,[(.0005,-r),(r*.5,-r*.92),(r*.95,-r*.4),(r,0),(r*.95,r*.4),(r*.5,r*.92),(.0005,r)],(0,0,z),(0,0,1),W,mat,n=18,ref=(1,0,0),squash=(.62,1.),wear=.55)
    for s in(-1,1): lathe(P,[(r*.5,0),(r*.45,.004),(.0004,.005)],(s*r*.60,0,z),(s,0,0),W,"gold",n=14,wear=.6)
def longsword():
    P=Part(); blade(P,.105,.90,.0270,.0165,.0052,"steel",.62); guard(P,.098,.105,"gold",.018); grip(P,-.095,.088,.0142); pommel(P,-.118,.026,"steel"); return P
def rustsword():
    P=Part(); blade(P,.075,.62,.0260,.0225,.0050,"rust",.5,nick=.16,brk=.045); guard(P,.068,.075,"rust",-.006,r=.0075,ball=.008); grip(P,-.075,.060,.0135,"cloth_rag"); pommel(P,-.092,.019,"rust"); return P
def halberd():
    P=Part(); tube(P,[(0,0,z) for z in np.linspace(-.95,1.02,24)],.0155,"wood",W,n=12,wear=.1,uvs=1.)
    for z in(-.93,.60,.98): lathe(P,[(.0165,-.03),(.021,-.026),(.021,.026),(.0165,.03)],(0,0,z),(0,0,1),W,"steel_dark",n=14)
    lathe(P,[(.0005,-.10),(.012,-.04),(.016,0)],(0,0,-.95),(0,0,1),W,"steel_dark",n=10,wear=.6)
    blade(P,1.00,.42,.021,.012,.0085,"steel",.25,point=.6)
    for s in(-1,1): # langhetti
        tube(P,[(s*.016,0,z) for z in np.linspace(.62,.98,6)],.005,"steel_dark",W,n=6)
    nu,nv=17,9
    for sx in(1,-1): # scure
        Q=np.zeros((nu,nv,3)); G=np.zeros((nu,nv))
        for i in range(nu):
            u=i/(nu-1)*2-1
            for j in range(nv): v=j/(nv-1); Q[i,j]=(sx*(.011*(1-v)**.7+.0004),-(.012+v*(.215-.045*u*u)),.86+u*(.045+.130*v**1.7)-.02*v); G[i,j]=sm(.75,1,v)
        grid(P,Q,W,"steel",0,wear=0,ridge=G,flip=sx>0,double=False)
    for sx in(1,-1): # becco
        Q=np.zeros((7,9,3)); G=np.zeros((7,9))
        for i in range(7):
            u=i/6*2-1
            for j in range(9): v=j/8; Q[i,j]=(sx*(.010*(1-v)*(1-abs(u)**2*.8)+.0003),.012+v*.17,.87+u*.040*(1-v)**.8-.055*v*v); G[i,j]=abs(u)**3
        grid(P,Q,W,"steel",0,wear=0,ridge=G,flip=sx<0,double=False)
    return P
def kingsword():
    P=Part(); blade(P,.20,1.46,.062,.050,.0115,"king_blade",.72,point=.13,nick=.10); guard(P,.18,.185,"steel_king",.055,r=.017,ball=.022)
    for s in(-1,1): tube(P,[(0,s*(.05+.02*k),.20+.030*k+.004*k*k) for k in range(6)],np.array([.013,.012,.010,.008,.005,.0006]),"gold",W,n=6)
    grip(P,-.24,.165,.0195); pommel(P,-.275,.040,"steel_king"); return P
def shield():
    """Scudo a mandorla: normale verso -Y, alto verso +Z."""
    P=Part(); nu,nv=33,41; Q=np.zeros((nu,nv,3)); B=np.zeros((nu,nv)); H=.86
    def half(v): return .285*(1-.0*v) if v>.62 else .285*max(0.0,1-((.62-v)/.62)**2.1)**.75+.0
    for i in range(nu):
        u=i/(nu-1)*2-1
        for j in range(nv):
            v=j/(nv-1); x=u*half(v); z=(v-.56)*H+.030*(1-u*u)*sm(.9,1,v); Q[i,j]=(x,-.075+.55*x*x*1.6+.10*(v-.5)**2,z)
    ridge=np.array([[.5*gs(i/(nu-1)-.5,.012) for j in range(nv)] for i in range(nu)])
    for i in range(nu):
        for j in range(nv): Q[i,j,1]-=.010*gs(i/(nu-1)-.5,.05)
    grid(P,Q,W,"shield",.011,wear=.02,rim=.0085,rimmat="steel",ridge=ridge)
    # stemma: calice-fiamma in rilievo
    y=lambda x,z:-.079+.88*x*x-.010*gs(x/.57,.05)+.10*((z/H+.56)-.5)**2
    for s in(-1,1):
        pts=[(s*.0,-.30),(s*.05,-.20),(s*.115,-.06),(s*.10,.08),(s*.045,.13),(s*.075,.22),(s*.03,.30)]; pts=[Vector((x,y(x,z)-.004,z)) for x,z in pts]
        tube(P,np.array([pts[min(int(t),5)].lerp(pts[min(int(t),5)+1],t-int(min(t,5))) for t in np.linspace(0,5.999,26)]),np.array([.0075*(1-.6*abs(q/25*2-1)**2) for q in range(26)]),"gold",W,n=8)
    lathe(P,[(.052,0),(.050,.010),(.036,.026),(.014,.036),(.0005,.038)],(0,-.088,.02),(0,-1,0),W,"steel",n=24,wear=.5)
    for k in range(16):
        v=.12+.8*(k%8)/7; s=1 if k<8 else -1; x=s*(half(v)-.022); z=(v-.56)*H; rivet(P,(x,y(x,z)-.001,z),(0,-1,0),.0065,W,"steel")
    for z in(-.09,.10): tube(P,[(-.11,-.045,z),(-.06,.005,z),(0,.02,z),(.06,.005,z),(.11,-.045,z)],.011,"leather",W,n=6)
    return P
def flask():
    P=Part(); lathe(P,[(.0005,-.055),(.030,-.052),(.043,-.030),(.045,-.005),(.036,.022),(.018,.040),(.014,.052),(.0145,.072),(.019,.076),(.019,.082),(.0005,.083)],(0,0,0),(0,0,1),W,"estus",n=28,wear=.1)
    lathe(P,[(.0475,-.012),(.0475,.0)],(0,0,0),(0,0,1),W,"gold",n=28); tube(P,[(math.sin(a)*.0205,math.cos(a)*.0205,.046) for a in np.linspace(0,6.283,25)[:-1]],.0035,"leather",W,closed=True); return P
ALL=dict(spada_lunga=longsword,spada_rugginosa=rustsword,alabarda=halberd,spadone_re=kingsword,scudo=shield,fiaschetta=flask)
