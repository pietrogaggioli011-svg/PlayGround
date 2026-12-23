"""Costruzione dei personaggi: cavaliere (giocatore), vuoto, alabardiere, Re di Cenere."""
import math, random, sys
import numpy as np, bpy
from mathutils import Vector, Matrix
import mh, forge as F
from scipy.ndimage import gaussian_filter
from forge import Part, Fit, grid, tube, lathe, rivet

def gs(x,s): return math.exp(-(x/s)**2)
def sm(a,b,x): t=min(max((x-a)/(b-a),0),1); return t*t*(3-2*t)

class Kit:
    def __init__(s, targets, height=1.80, seed=3):
        random.seed(seed); np.random.seed(seed)
        s.h=mh.Human(targets,height); h=s.h; b=h.body_mesh("tmp"); s.bvh=F.bvh_of(b); bpy.data.objects.remove(b)
        s.P=Part(); s.L=Part()          # P: centrale; L: lato sinistro da specchiare
        eye=[h.v[i] for g in("helper-l-eye","helper-r-eye") for f,_ in h.groups[g] for i in f]; s.eye=Vector(np.mean(eye,0))
        s.k=height/1.8; s.extra=[]
        s.dors=((h.J("index_01_l")-h.J("hand_l")).cross(h.J("pinky_01_l")-h.J("hand_l"))).normalized()
        if s.dors.x<0: s.dors=-s.dors
    # ---- limiti di materiale
    def under(s, torso="mail", legs="leather", arms=None, feet="leather", hands="leather", head=None, off=.002, smooth=3):
        h=s.h; dom={}
        for bn,l in h.w.items():
            for i,x in l:
                if x>dom.get(i,("",0))[1]: dom[i]=(bn,x)
        def reg(bs): 
            S={i for i,(b,_) in dom.items() if any(b.startswith(q) for q in bs)}; return S
        def add(bs,mat,o,sm_):
            S=reg(bs); idx={tuple(h.v[i]):i for i in range(mh.N_BODY)}
            ob=h.body_mesh("u",keep=lambda c:idx.get(tuple(c)) in S,offset=o,smooth=sm_); F.from_object(s.P,ob,mat)
        if torso: add(["pelvis","spine","clavicle","neck"]+([] if arms else ["upperarm","lowerarm"]),torso,off,smooth)
        if arms: add(["upperarm","lowerarm","clavicle"],arms,off*.8,2)
        if legs: add(["thigh","calf","pelvis"],legs,off,2)
        if feet: add(["foot","ball","calf"],feet,.006,3)
        if hands: add(["hand","index","middle","ring","pinky","thumb","lowerarm"],hands,.0022,0)
        if head: add(["head","neck"],head,0,0)
    # ---- arti
    def limb(s,a,b,front,t0,t1,a0,a1,bone,mat,off=.012,nu=22,nv=14,rim=.003,rimmat=None,ends=None,thick=.0025,smooth=1.6,part=None,rmax=.16,ridge=None,rmin=0):
        P=Fit(s.bvh,a,b,front,rmax).surf(t0,t1,a0,a1,nu,nv,off,smooth,ends,rmin); wrap=abs(a1-a0)>=359
        grid(part or s.L,P,bone,mat,thick,wrap,rim=rim,rimmat=rimmat,ridge=ridge); return P
    def leg_armor(s,mat="steel",trim="gold",bulk=1.,spike=False):
        h=s.h; hip,kn,an=h.J("thigh_l"),h.J("calf_l"),h.J("foot_l"); fr=Vector((0.1,-1,0)); L=s.L
        fl=lambda u,v:.013*bulk+.006*gs(u-.5,.05)+.002*math.cos(u*math.pi*14)*math.sin(v*math.pi)
        s.limb(hip,kn,fr,.30,.86,-105,105,"thigh_l",mat,fl,26,16,.0032,trim,ends=lambda u:(-.05*gs(u-.5,.3)+.03*gs(u-.05,.15),0))
        for k,(a,b,w,o) in enumerate(((.80,.93,{"thigh_l":.75,"calf_l":.25},.017),)): s.limb(hip,kn,fr,a,b,-85,85,w,mat,o*bulk,18,5,.0026,trim)
        # ginocchiera a cupola con ala
        c=kn; ax=(kn-hip).normalized()
        P=np.zeros((21,13,3)); f=Vector((0,-1,0)); f=(f-ax*f.dot(ax)).normalized(); sd=ax.cross(f)
        if sd.x<0: sd=-sd
        for i in range(21):
            u=i/20*2-1
            for j in range(13):
                v=j/12*2-1; a=u*1.65; wing=.035*sm(.55,1,u)*(1-abs(v)*.4)
                r=.076*bulk*math.sqrt(max(0,1-(v*.62)**2))+.012*gs(u,.12)
                P[i,j]=c+f*(math.cos(a)*r+.004-wing*.3)+sd*(math.sin(a)*(r*.95+wing))+ax*(v*(.062+.03*sm(.6,1,u)))
        grid(L,P,{"thigh_l":.5,"calf_l":.5},mat,.003,rim=.0032,rimmat=trim,flip=True)
        s.limb(kn,an,fr,.10,.24,-85,85,{"thigh_l":.2,"calf_l":.8},mat,.016*bulk,18,5,.0026,trim)
        s.limb(kn,an,fr,.17,.93,-180,180,"calf_l",mat,lambda u,v:.011*bulk+.007*gs(u-.5,.05)+.012*sm(.85,1,v),30,16,.003,trim)
        if spike: 
            tube(L,[c+f*(.07+.02*k) -ax*(.004*k*k) for k in range(6)],[.018,.015,.012,.008,.004,.0005],mat,{"thigh_l":.5,"calf_l":.5},n=8)
        # scarpe a lame
        toe=h.T("ball_l"); ball=h.J("ball_l"); heel=an+Vector((0,.05,-.03)); up=Vector((0,0,1)); fd=(Vector((toe.x,toe.y,0))-Vector((an.x,an.y,0))).normalized(); side=fd.cross(up)
        n=7; tip=toe+fd*.035
        for k in range(n):
            t0,t1=k/n,(k+1.35)/n; p0=Vector((an.x,an.y,0))+fd*.005; p1=Vector((tip.x,tip.y,0)); Q=np.zeros((13,4,3))
            for i in range(13):
                a=(i/12*2-1)*1.62
                for j in range(4):
                    t=t0+(t1-t0)*j/3; c2=p0.lerp(p1,min(t,1.02)); hh=(.104*max(0,1-t)**1.25+.040)*(1-.5*sm(.85,1.05,t)); ww=(.044+.014*math.sin(min(t,1)*2.6))*(1-.72*sm(.72,1.08,t)); g=1+.02*(j/3)
                    Q[i,j]=c2+up*(max(math.cos(a),0)**.8*hh*g*bulk+.012+.004*gs(a,.2))+side*(math.sin(a)*ww*g*bulk)
            grid(L,Q,"foot_l" if (t0+t1)/2<.68 else "ball_l",mat,.002,rim=.0018,rimmat=mat,sides="V")
        Q=np.zeros((15,7,3)); hc=Vector((an.x,an.y,0))
        for i in range(15):
            a=(i/14*2-1)*1.75
            for j in range(7): z=.004+.105*j/6; rr=.047-.010*sm(.04,.1,z); Q[i,j]=hc-fd*(math.cos(a)*(rr+.028-.018*sm(.03,.1,z)))+side*(math.sin(a)*rr)+up*z
        grid(L,Q,"foot_l",mat,.002,rim=.0022,rimmat=trim)
        lathe(L,[(.030,-.0),(.028,.012),(.018,.022),(.0005,.027)],tip-fd*.012+up*.022-Vector((0,0,tip.z)),fd,"ball_l",mat,n=14,ref=up,squash=(.62,1.0))
    def arm_armor(s,mat="steel",trim="gold",bulk=1.,pauld=1.,spike=0,lames=5):
        h=s.h; sh,el,wr=h.J("upperarm_l"),h.J("lowerarm_l"),h.J("hand_l"); L=s.L
        out=Vector((.75,-.35,.6)); eb=(sh-el).normalized()+(wr-el).normalized(); eb=-eb.normalized() # punta del gomito
        s.limb(sh,el,out,.38,.84,-180,180,"upperarm_l",mat,lambda u,v:.010*bulk+.004*gs(u-.5,.05),24,10,.0026,trim)
        up=(el-sh).normalized(); lo=(wr-el).normalized(); ax=(up+lo).normalized(); sd=ax.cross(eb).normalized()
        P=np.zeros((19,11,3))
        for i in range(19):
            u=i/18*2-1
            for j in range(11):
                v=j/10*2-1; a=u*1.7; r=.058*bulk*math.sqrt(max(0,1-(v*.6)**2))+.010*gs(u,.15); wing=.03*sm(.6,1,u)
                P[i,j]=el+eb*(math.cos(a)*r-.002)+sd*(math.sin(a)*(r+wing))+ax*(v*(.046+.026*sm(.6,1,u)))
        grid(L,P,{"upperarm_l":.5,"lowerarm_l":.5},mat,.0028,rim=.0028,rimmat=trim,flip=True)
        dr=s.dors
        s.limb(el,wr,dr,.16,.80,-180,180,"lowerarm_l",mat,lambda u,v:.010*bulk+.004*gs(u-.5,.06),24,12,.0026,trim)
        s.limb(el,wr,dr,.62,1.0,-180,180,"lowerarm_l",mat,lambda u,v:.014*bulk+.030*bulk*(1-v)**1.6,26,9,.003,trim)
        # mano: piastra dorsale e falangi
        mid=h.J("middle_01_l"); s.limb(wr,mid,dr,.08,1.05,-78,78,"hand_l",mat,.0055*bulk,14,8,.0018,trim,rmax=.07,smooth=1.)
        for fn in("index","middle","ring","pinky"):
            a=h.J(f"{fn}_01_l")
            rivet(L,a+dr*.017,dr,.0055*bulk,"hand_l",trim)
            for q in(1,2,3):
                A,B=h.J(f"{fn}_0{q}_l"),h.T(f"{fn}_0{q}_l"); s.limb(A,B,dr,.08,.98,-85,85,f"{fn}_0{q}_l",mat,.0034*bulk,7,4,0,rmax=.03,thick=.0014,smooth=.6)
        for q in(2,3): A,B=h.J(f"thumb_0{q}_l"),h.T(f"thumb_0{q}_l"); s.limb(A,B,dr,.05,.95,-85,85,f"thumb_0{q}_l",mat,.0034*bulk,7,4,0,rmax=.03,thick=.0014,smooth=.6)
        # spallaccio: lame sovrapposte
        c=sh+Vector((-.012,.0,.004)); ax=Vector((.80,0,-.60)).normalized(); upv=Vector((.60,0,.80)); fw=Vector((0,-1,0)); R=.098*pauld
        for k in range(lames):
            q=k/(lames-1); t0=-.52+q*.95; t1=t0+.42 if k else t0+.62; Q=np.zeros((25,7,3)); amax=1.62-.10*k
            for i in range(25):
                u=i/24*2-1; a=u*amax
                for j in range(7):
                    t=t0+(t1-t0)*j/6; r=R*math.sqrt(max(.05,1-max(-t,0)**2*1.35))*(1-.13*max(t,0))+.0045*(lames-k)+.006*(j/6)**3
                    Q[i,j]=c+ax*(t*R*1.25)+upv*(math.cos(a)*r)+fw*(math.sin(a)*r*1.02)
            w={"clavicle_l":max(0,.75-q*.9),"upperarm_l":.25+q*.75,"spine_03":.15 if k==0 else 0}
            grid(L,Q,w,mat,.003,rim=.0034 if k in(0,lames-1) else .0022,rimmat=trim if k in(0,lames-1) else mat,ridge=None)
            for u in(-.86,.86): a=u*amax; j=5; i=int((u+1)/2*24); n=(Vector(Q[i,j])-c); n=(n-ax*n.dot(ax)).normalized(); rivet(L,Q[i,j],n,.0042,w,trim)
        if pauld>1.05: # guardacollo
            Q=np.zeros((15,6,3))
            for i in range(15):
                a=(i/14*2-1)*.95
                for j in range(6): Q[i,j]=c+ax*(-.045*pauld)+upv*(math.cos(a)*(R*.92+j*.014*pauld))+fw*(math.sin(a)*(R*.92+j*.010*pauld))-ax*(.006*j)
            grid(L,Q,{"clavicle_l":.7,"spine_03":.3},mat,.003,rim=.0036,rimmat=trim)
        for k in range(spike):
            a=(-.5+k/(max(spike-1,1)))*1.1; d=(upv*math.cos(a)+fw*math.sin(a)+ax*.25).normalized(); b=c+d*R*.98
            tube(L,[b+d*(.030*m)+Vector((0,0,.006*m*m)) for m in range(6)],[.017,.0145,.0115,.008,.0045,.0006],mat,{"clavicle_l":.5,"upperarm_l":.5},n=8)
    def torso(s,mat="steel",trim="gold",bulk=1.,fauld=5,tasset=True):
        h=s.h; a=Vector((0,.012,.95*s.k)); b=Vector((0,.012,1.50*s.k)); fr=(0,-1,0); fit=Fit(s.bvh,a,b,fr,.21); P=s.P
        T=lambda z:(z*s.k-a.z)/(b.z-a.z)
        def brk(u,v): x=(u-.5); return .016*bulk+.011*sm(.35,0,v)+.012*sm(.25,.45,abs(x))*sm(.4,.9,v)+.018*bulk*gs(x,.035)*sm(0,.5,v+.15)*1.0+.020*bulk*math.sin(min(v*1.25,1)*math.pi)*gs(x,.30)+.0035*math.cos(x*math.pi*26)*sm(.08,.2,abs(x))*(1-sm(.55,.8,v))
        nu,nv=54,26
        S=fit.surf(T(1.165),T(1.475),-100,100,nu,nv,brk,2.2,ends=lambda u:(0.03*gs(u-.5,.12)*-1,-.055*gs(u-.5,.16)-.30*sm(.24,.46,abs(u-.5))),rmin=.09)
        rd=np.array([[.75*gs(i/(nu-1)-.5,.012) for j in range(nv)] for i in range(nu)])
        grid(P,S,"spine_03",mat,.0035,rim=.0045,rimmat=trim,ridge=rd,wear=.012)
        S=fit.surf(T(1.03),T(1.215),-104,104,nu,14,lambda u,v:.010*bulk+.012*bulk*gs(u-.5,.035)+.004*bulk*gs(u-.5,.3)*v-.006*sm(.6,1,v),2,ends=lambda u:(0,.10*gs(u-.5,.10)))
        grid(P,S,lambda u,v:{"spine_01":.45*(1-v),"spine_02":.55,"spine_03":.45*v},mat,.003,rim=.0035,rimmat=trim)
        S=fit.surf(T(1.04),T(1.49),100,260,40,24,lambda u,v:.013*bulk+.010*(math.cos((u-.5)*math.pi*2)**2)*v-.006*gs(u-.5,.05),2.4,ends=lambda u:(0,-.05*gs(u-.5,.2)-.30*sm(.22,.46,abs(u-.5))),rmin=.09)
        grid(P,S,lambda u,v:{"spine_03":sm(.2,.5,v)+.01,"spine_02":1-sm(.2,.5,v)},mat,.003,rim=.004,rimmat=trim)
        for sx in(-1,1): # cinghie spalla
            for zz in(0,):
                pts=[(sx*.115*bulk,-.125,1.42*s.k),(sx*.122*bulk,-.10,1.47*s.k),(sx*.124*bulk,-.03,1.50*s.k),(sx*.118*bulk,.05,1.49*s.k),(sx*.11*bulk,.10,1.44*s.k)]
                tube(P,pts,.012,"leather",{"spine_03":.8,"clavicle_l" if sx>0 else "clavicle_r":.2},n=6,wear=.2)
        # gorgiera
        nk=Vector((0,-.012,1.455*s.k)); ax=Vector((0,-.18,1)).normalized()
        for k in range(4): lathe(P,[(.112-.013*k+.006,.0),(.108-.013*k,.012),(.098-.012*k,.034),(.099-.012*k,.040)],nk+ax*(.022*k),ax,{"spine_03":1-.22*k,"neck_01":.22*k},mat,n=36,ref=(0,-1,0),squash=(1.08*bulk,1.0*bulk),wearf=lambda q:.8 if q>.9 or q<.1 else .15)
        # falda e scarselle
        a2=Vector((0,.012,.80*s.k)); b2=Vector((0,.012,1.08*s.k)); hp=Fit(s.bvh,a2,b2,fr,.30)
        for k in range(fauld):
            z1=1.055-.034*k; z0=z1-.050; f=lambda z:(z*s.k-a2.z)/(b2.z-a2.z)
            S=hp.surf(f(z0),f(z1),-180,180,56,5,lambda u,v,k=k:.014*bulk+.0065*k*bulk+.008*(1-v)+.006*gs(u-.5,.03),3.,rmin=.12)
            grid(P,S,{"pelvis":.8,"spine_01":.2} if k<1 else {"pelvis":1.},mat,.0025,wrap=True,rim=.0028,rimmat=trim if k==fauld-1 else mat,sides="v")
        if tasset:
            hip,kn=h.J("thigh_l"),h.J("calf_l"); fit=Fit(s.bvh,hip,kn,(.38,-1,0),.2)
            S=fit.surf(.02,.47,-62,62,18,16,lambda u,v:.040*bulk+.010*gs(u-.5,.07)+.004*math.cos(u*math.pi*8),2.5,ends=lambda u:(0,.05*gs(u-.5,.2)-.05),rmin=.085)
            grid(s.L,S,{"pelvis":.45,"thigh_l":.55},mat,.003,rim=.0038,rimmat=trim)
    def belt(s,z=1.03,mat="leather",buckle="gold",off=.026):
        a=Vector((0,.012,.9*s.k)); b=Vector((0,.012,1.1*s.k)); f=lambda q:(q*s.k-a.z)/(b.z-a.z); fit=Fit(s.bvh,a,b,(0,-1,0),.3)
        S=fit.surf(f(z-.022),f(z+.022),-180,180,56,4,off,3); grid(s.P,S,{"pelvis":.7,"spine_01":.3},mat,.004,wrap=True,rim=.002,rimmat=mat)
        p=Vector(S[28,2])+Vector((0,-.004,0)); tube(s.P,[p+Vector((x*.026,0,y*.026)) for x,y in((-1,-1),(1,-1),(1,1),(-1,1))],.0045,buckle,{"pelvis":.7,"spine_01":.3},closed=True); tube(s.P,[p+Vector((-.026,-.002,0)),p+Vector((.02,-.004,0))],.003,buckle,{"pelvis":.7,"spine_01":.3})
        for i,sc in((14,1.),(43,.85)): # borse
            q=Vector(S[i,1]); n=(q-Vector((0,.012,q.z))).normalized(); t=n.cross(Vector((0,0,1)))
            Q=np.zeros((14,8,3))
            for k in range(14):
                an=k/14*2*math.pi
                for j in range(8):
                    v=j/7; r=math.sin(v*math.pi*.94+.1)**.5; Q[k,j]=q+n*(.022+math.cos(an)*.022*r*sc)+t*(math.sin(an)*.036*r*sc)-Vector((0,0,1))*(v*.085*sc-.01)
            grid(s.P,Q,{"pelvis":1.},"leather",.0,wrap=True,wear=0,flip=True)
    def scarf(s,mat="cloth_red",r=.158,n=3):
        c=Vector((0,-.01,1.485*s.k))
        for k in range(n):
            pts=[];rr=[]
            for i in range(40):
                a=i/40*2*math.pi; q=r-.012*k+.008*math.sin(a*3+k*2)+.004*math.sin(a*7+k); pts.append(c+Vector((math.sin(a)*q*1.08,-math.cos(a)*q*.95,.021*k+.012*math.sin(a*2+k*1.3)-.022*math.cos(a)))); rr.append(.021+.005*math.sin(a*5+k)+.003*math.sin(a*11))
            tube(s.P,pts,np.array(rr),mat,{"spine_03":.75,"neck_01":.25},closed=True,n=10,wear=0)
    def cloth(s,name,rows,bones,top,mat,nu,nv,folds,tear=.16):
        """rows: funzione(u,v)->posizione; bones: catene [col][riga] per la simulazione."""
        P=np.zeros((nu,nv,3)); B=np.zeros((nu,nv))
        for i in range(nu):
            for j in range(nv):
                u,v=i/(nu-1),j/(nv-1); P[i,j]=rows(u,v); d=min((1-v)*1.1,min(u,1-u)*1.6); B[i,j]=min(d/tear,1)
        nc=len(bones); nr=len(bones[0])
        def w(u,v):
            r={}; cu=u*(nc-1); c0=int(min(cu,nc-2)) if nc>1 else 0; fu=cu-c0 if nc>1 else 0; rv=v*nr
            for c,x in((c0,1-fu),(c0+1,fu)):
                if x<=0 or c>=nc: continue
                rr=rv-.5; r0=int(math.floor(rr)); f=rr-r0
                for q,y in((r0,1-f),(r0+1,f)):
                    n=top if q<0 else bones[c][min(q,nr-1)]
                    if v<.04: n=top
                    if isinstance(n,dict):
                        for a,b in n.items(): r[a]=r.get(a,0)+b*x*y
                    else: r[n]=r.get(n,0)+x*y
            return r
        grid(s.P,P,w,mat,0,wear=0,b=B,double=False)
    def cape(s,mat="cloth_red",length=1.18,width=1.,z=1.475,flare=.32):
        h=s.h; k=s.k; nr=5; cols=["l","c","r"]
        def pos(u,v):
            x=(u*2-1); a=x*1.45; y0=.118; w=.205*width
            top=Vector((math.sin(a)*w,.030+math.cos(a)*(y0+.02)-.075*abs(x)**3,z*k-.035*abs(x)**1.5+.0))
            d=v*length*k; spread=1+flare*v*1.6; fold=(.026*math.sin(x*9.5+.6)+.014*math.sin(x*21+1.))*sm(0,.35,v)*(1+.5*v)
            return Vector((top.x*spread, top.y+ .055*sm(0,.25,v)+.05*v+fold+ (.02*abs(x))*v, top.z-d-(.05*math.sin(x*3+1))*v))
        ch=[]
        for c,x in zip(cols,(1.,0.,-1.)):
            u=(1-(x+1)/2); u=1-u; names=[]
            for r in range(nr):
                n=f"cape_{c}_{r+1}"; s.extra.append((n,"spine_03" if r==0 else f"cape_{c}_{r}",pos(u if c!="c" else .5,r/nr),pos(u if c!="c" else .5,(r+1)/nr),(0,1,0))); names.append(n)
            ch.append(names)
        s.cloth("cape",pos,ch[::-1],{"spine_03":1.},mat,61,46,None)
    def tabard(s,mat="cloth_red",length=.62,width=.15,back=True,z=1.0,off=.055):
        k=s.k; nr=3
        a=Vector((0,.012,.8*k)); b=Vector((0,.012,1.1*k)); fit=Fit(s.bvh,a,b,(0,-1,0),.3)
        for nm,sg in(("tabf",-1),("tabb",1)):
            if sg>0 and not back: continue
            yy=abs(Vector(fit.surf(.6,.7,0 if sg<0 else 180,1 if sg<0 else 181,2,2,0,.1)[0,0]).y-.0)+off
            def pos(u,v,sg=sg,yy=yy):
                x=u*2-1; return Vector((x*width*(1+.22*v),sg*(yy+.03*math.sin(v*2.2)+.012*math.sin(x*8+sg)*sm(0,.4,v)-.05*x*x),z*k-v*length*k))
            names=[]
            for r in range(nr):
                n=f"{nm}_{r+1}"; s.extra.append((n,"pelvis" if r==0 else f"{nm}_{r}",pos(.5,r/nr),pos(.5,(r+1)/nr),(0,sg,0))); names.append(n)
            s.cloth(nm,pos,[names,names],{"pelvis":1.},mat,25,30,None,tear=.2)
    # ---- elmi
    def head_shell(s,l0,l1,p0,p1,off,nu,nv,mat,smooth=2.5,**kw):
        """Guscio sferico attorno alla testa. l = latitudine(phi) in gradi, p = longitudine (0 = fronte)."""
        C=s.eye.copy(); C.y=s.h.J("head").y-.012; s.C=C; wrap=abs(p1-p0)>=359; R=np.zeros((nu,nv)); D={}
        for i in range(nu):
            ph=math.radians(p0+(p1-p0)*i/(nu if wrap else nu-1)); lo=l0(math.degrees(ph)) if callable(l0) else l0; hi=l1(math.degrees(ph)) if callable(l1) else l1
            for j in range(nv):
                la=math.radians(lo+(hi-lo)*j/(nv-1)); d=Vector((math.sin(ph)*math.cos(la),-math.cos(ph)*math.cos(la),math.sin(la))); D[i,j]=(d,math.degrees(ph),math.degrees(la)); g=s.bvh.ray_cast(C,d,.22); R[i,j]=min(g[3] if g[0] else .13,.135)
        R=gaussian_filter(R,smooth,mode=("wrap" if wrap else "nearest","nearest")); P=np.zeros((nu,nv,3)); rd=np.zeros((nu,nv))
        for (i,j),(d,ph,la) in D.items():
            o=off(ph,la,d); 
            if isinstance(o,tuple): o,e=o; P[i,j]=C+d*(R[i,j]+o)+Vector(e)
            else: P[i,j]=C+d*(R[i,j]+o)
        grid(s.P,P,"head",mat,wrap=wrap,**kw); return P
    def helm_knight(s,mat="steel",trim="gold"):
        crest=lambda d:.015*gs(d.x,.055)
        brow=lambda p:10-3*gs(p,30) if abs(p)<78 else 10-52*sm(78,104,abs(p))
        nu=72; s.head_shell(brow,89.5,-180,180,lambda p,l,d:.017+crest(d)*sm(-5,25,l)+.004*sm(60,89,l),nu,26,mat,thick=.003,rim=.0036,rimmat=trim,sides="v")
        # coda del sallet
        s.head_shell(-46,-20,100,260,lambda p,l,d:.022+.032*sm(-24,-46,l)*gs(p-180,70),40,8,mat,thick=.003,rim=.0036,rimmat=trim)
        # visiera a becco con fori
        nu,nv=96,44; msk=np.ones((nu-1,nv-1),bool)
        for i in range(nu-1):
            for j in range(nv-1):
                p=-86+172*(i+.5)/(nu-1); l=-60+(61.5)*(j+.5)/(nv-1)
                for q in range(5):
                    if 13+q*8.5<abs(p)<17+q*8.5 and -30+1.5*q<l<-13-1.2*q: msk[i,j]=False
        beak=lambda p,l:.050*gs(p,34)*gs(l+22,26)+.008*gs(p,7)*gs(l+20,30)
        s.head_shell(-60,lambda p:1.5+2.5*gs(p,14)-4*sm(60,86,abs(p)),-86,86,lambda p,l,d:.020+beak(p,l)+.005*gs(l-1,5)+.022*sm(-35,-60,l),nu,nv,mat,mask=msk,thick=.0028,rim=.0032,rimmat=trim)
        Q=np.zeros((41,14,3)); c0=Vector((0,-.022,0))
        for i in range(41):
            a=(i/40*2-1)*1.75
            for j in range(14):
                v=j/13; rr=.118-.012*math.sin(v*math.pi)-.004*v+.016*gs(a,.10)+.012*gs(v,.15); Q[i,j]=Vector((math.sin(a)*rr*1.0,-math.cos(a)*(rr+.008)-.026,(1.478+.140*v+.012*gs(a,.5)*v-.045*abs(a/1.75)**2*v)*s.k))
        grid(s.P,Q,lambda u,v:{"spine_03":.75-.35*v,"neck_01":.25+.35*v},mat,.003,rim=.0034,rimmat=trim)
        for sx in(-1,1): 
            c=s.C+Vector((sx*.100,-.005,.012)); rivet(s.P,c,(sx,0,0),.017,"head",trim); rivet(s.P,c+Vector((sx*.008,0,0)),(sx,0,0),.008,"head",mat)
    def helm_bucket(s,mat="steel_dark",trim="steel"):
        C=s.eye.copy(); C.y=s.h.J("head").y-.012; s.C=C
        nu,nv=80,34; P=np.zeros((nu,nv,3)); m=np.ones((nu,nv-1),bool)
        for i in range(nu):
            a=i/nu*2*math.pi; 
            for j in range(nv):
                z=-.155+.285*j/(nv-1); t=j/(nv-1); rx=.112-.012*sm(.55,1,t); ry=.135-.018*sm(.55,1,t)+.018*gs(a if a<math.pi else a-2*math.pi,.5)*(1-t*.5); P[i,j]=C+Vector((math.sin(a)*rx,-math.cos(a)*ry-.004,z))
        for i in range(nu):
            p=((i+.5)/nu*360+180)%360-180
            for j in range(nv-1):
                z=-.155+.285*(j+.5)/(nv-1)
                if 5<abs(p)<62 and -.004<z<.012: m[i,j]=False
                if 12<abs(p)<50 and int(abs(p)/4.5)%2==0 and -.085<z<-.04 and j%3!=0: m[i,j]=False
        grid(s.P,P,"head",mat,.003,wrap=True,mask=m,rim=.004,rimmat=trim,sides="vV")
        lathe(s.P,[(1,0),(.93,.012),(.6,.030),(.25,.038),(.001,.040)],C+Vector((0,-.004,.128)),(0,0,1),"head",mat,n=48,ref=(0,-1,0),squash=(.117,.100),fn=None) if False else None
        Q=np.zeros((nu,7,3))
        for i in range(nu):
            for j in range(7): q=1-j/6; Q[i,j]=Vector((C.x,C.y-.004,C.z+.13))+Vector(((P[i,-1][0]-C.x)*q,(P[i,-1][1]-C.y+.004)*q,.026*(1-q*q)))
        grid(s.P,Q,"head",mat,.0,wrap=True)
        tube(s.P,[C+Vector((0,-.158,-.15+.03*k)) + Vector((0,.026*sm(0,.3,k/9)*0+.0015*k,0)) for k in range(10)],.006,trim,"head"); tube(s.P,[C+Vector((math.sin(a)*.116,-math.cos(a)*.139-.006,.022)) for a in np.linspace(-1.2,1.2,17)],.0055,trim,"head")
    def helm_crown(s,mat="steel_dark",trim="gold"):
        s.helm_knight(mat,trim); C=s.C
        for k in range(11): # corona di punte
            a=(k/11)*2*math.pi+math.pi/11*0; b=C+Vector((math.sin(a)*.112,-math.cos(a)*.128,.045)); d=Vector((math.sin(a)*.42,-math.cos(a)*.42,1)).normalized(); L=.17+.06*math.cos(a)+.02*random.random()
            tube(s.P,[b+d*(L*t)+Vector((math.sin(a),-math.cos(a),0))*(.03*t*t) for t in np.linspace(0,1,8)],[.013,.012,.0105,.009,.007,.005,.003,.0005],mat if k%2 else trim,"head",n=6)
        tube(s.P,[C+Vector((math.sin(a)*.118,-math.cos(a)*.134,.040)) for a in np.linspace(0,2*math.pi,41)[:-1]],.009,trim,"head",closed=True)
    def helm_kettle(s,mat="rust",trim="rust"):
        C=s.eye.copy(); C.y=s.h.J("head").y-.012; s.C=C; o=C+Vector((.004,0,.035)); ax=Vector((.06,-.10,1)).normalized()
        lathe(s.P,[(.150,-.012),(.151,-.009),(.118,.012),(.104,.022),(.103,.045),(.092,.078),(.066,.104),(.03,.118),(.0005,.122)],o,ax,"head",mat,n=40,ref=(0,-1,0),squash=(1.12,1.0),fn=lambda t,k:1+.02*math.sin(t*3)+.015*math.sin(t*7),wearf=lambda q:.9 if q<.15 else .2)
        lathe(s.P,[(.098,.02),(.10,-.0),(.14,-.013),(.150,-.0125)],o,ax,"head","void",n=40,ref=(0,-1,0),squash=(1.12,1.0))
    def hood(s,mat="cloth_rag"):
        P=s.head_shell(-48,89.5,58,302,lambda p,l,d:.018+.006*math.sin(p*.16+l*.1)+.012*sm(20,-60,l)+.010*gs(d.x,.05)*sm(0,60,l),54,26,mat,thick=0,wear=0,b=np.ones((54,26)),double=False)
        Q=np.zeros((49,10,3)); c=Vector((0,-.0,1.43*s.k)); Bb=np.zeros((49,10))
        for i in range(49):
            a=i/48*2*math.pi
            for j in range(10): v=j/9; r=.080+.165*v; Q[i,j]=c+Vector((math.sin(a)*r*1.15,-math.cos(a)*r*.80+.01,.085-.105*v**2.2+.010*math.sin(a*7)*v+.012*math.sin(a*3+1)*v)); Bb[i,j]=min(1,(1-v)*2.5)
        grid(s.P,Q,{"spine_03":.8,"neck_01":.2},mat,0,wear=0,b=Bb,flip=True,double=False)
    def tunic(s,mat="cloth_rag",z0=.66,z1=1.44,off=.016):
        k=s.k; a=Vector((0,.012,z0*k)); b=Vector((0,.012,z1*k)); fit=Fit(s.bvh,a,b,(0,-1,0),.19); nu,nv=72,44; f=lambda u,v:off+.05*(1-v)**1.5+.006*math.sin(u*math.pi*18+v*3)*(1-v*.6)+.004*math.sin(u*41+v*17)
        S=fit.surf(0,1,-180,180,nu,nv,f,3.,rmin=.10)
        j0=int((1.0-z0)/(z1-z0)*(nv-1)); cx=np.array([0,.012])
        for i in range(nu):   # sotto il cavallo il raggio colpirebbe l'interno coscia: si estrude dal bacino
            d0=S[i,j0,:2]-cx; r0=np.linalg.norm(d0)
            for j in range(j0): v=1-j/j0; S[i,j,:2]=cx+d0/r0*(r0+.055*v+.014*math.sin(i/nu*2*math.pi*8+v*3)*v)
        B=np.array([[min(1,(j/(nv-1))*2.6)*min(1,.25+(1-j/(nv-1))*8) for j in range(nv)] for i in range(nu)])
        def w(u,v):
            z=z0+(z1-z0)*v; sx=math.sin(u*2*math.pi-math.pi); lr=sm(-.5,.5,sx); r={}
            if z<1.0: q=sm(.98,.70,z)*.75; r={"pelvis":1-q,"thigh_l":q*lr,"thigh_r":q*(1-lr)}
            elif z<1.12: q=sm(1.0,1.12,z); r={"pelvis":1-q,"spine_01":q}
            elif z<1.22: q=sm(1.12,1.22,z); r={"spine_01":1-q,"spine_02":q}
            else: q=sm(1.22,1.3,z); r={"spine_02":1-q,"spine_03":q}
            return r
        grid(s.P,S,w,mat,0,wrap=True,wear=0,b=B,double=False)
    def finish(s,name,ao=True):
        s.P.merge(s.L); s.P.merge(s.L.mirror()); h=s.h; ex=list(s.extra)
        for sd in("l","r"): # ossa d'impugnatura
            H=h.J(f"hand_{sd}"); I,Pk,M=h.J(f"index_01_{sd}"),h.J(f"pinky_01_{sd}"),h.J(f"middle_01_{sd}"); y=(I-Pk).normalized(); d=(M-H).normalized(); z=(d-y*d.dot(y)).normalized(); palm=y.cross(z); dors=s.dors if sd=="l" else Vector((-s.dors.x,s.dors.y,s.dors.z))
            if palm.dot(dors)>0: palm=-palm
            c=H.lerp(M,.86)+palm*.030; ex.append((f"grip_{sd}",f"hand_{sd}",c,c+y*.08,z))
        e,w=h.J("lowerarm_l"),h.J("hand_l"); out=s.dors; c=e.lerp(w,.62)+out*.065; ex.append(("shield_l","lowerarm_l",c,c+(w-e).normalized()*.08,out))
        arm=h.armature("Armature",ex); o=F.build(name,s.P,F.mats,arm,ao); return arm,o

def knight():
    k=Kit(mh.MUSC,1.80,3); k.under(torso="mail",legs="cloth_dark",arms=None,head="void"); k.torso(); k.belt(z=1.035,off=.032); k.leg_armor(); k.arm_armor(); k.helm_knight(); k.scarf(); k.cape(); k.tabard(length=.50,width=.115); return k.finish("Cavaliere")
def hollow():
    k=Kit(mh.HOLLOW,1.74,5); k.under(torso="skin",legs="skin",arms="skin",feet="skin",hands="skin",head="skin",off=0,smooth=0)
    h=k.h; ob=h.body_mesh("eyes",groups=("helper-l-eye","helper-r-eye")); 
    for v in ob.data.vertices: v.co.y+=.002
    F.from_object(k.P,ob,"ember_eye"); k.tunic(); k.belt(z=1.02,off=.034,buckle="rust"); k.hood(); k.helm_kettle()
    Lk=k.L; k.L=Part(); s=k; k.arm_armor("rust","rust",.9,.95,lames=3); one=k.L; k.L=Lk; k.P.merge(one.mirror())  # un solo braccio corazzato
    # fasce alle gambe
    for t in range(7):
        P=Fit(k.bvh,h.J("calf_l"),h.J("foot_l"),(0,-1,0),.12).surf(.18+t*.105,.32+t*.105,-180,180,20,3,.006+.002*(t%2),1.); grid(k.L,P,"calf_l","cloth_rag",0,wrap=True,wear=0,b=np.ones((20,3)),double=False)
    return k.finish("Vuoto")
def halberdier():
    k=Kit(mh.MUSC,1.96,8); k.under(torso="mail",legs="mail",arms=None,head="void",feet="leather"); k.torso("steel_dark","steel",1.08); k.belt(z=1.035,off=.036,buckle="steel"); k.leg_armor("steel_dark","steel",1.06); k.arm_armor("steel_dark","steel",1.06,1.22,lames=5); k.helm_bucket(); k.tabard("cloth_dark",length=.66,width=.15); k.scarf("cloth_dark",r=.14,n=2); return k.finish("Alabardiere")
def king():
    k=Kit(mh.MUSC,1.86,11); k.under(torso="mail",legs="mail",arms=None,head="void",feet="leather"); k.torso("steel_king","gold",1.10); k.belt(z=1.035,off=.040); k.leg_armor("steel_king","gold",1.08,spike=True); k.arm_armor("steel_king","gold",1.08,1.34,spike=4,lames=6); k.helm_crown("steel_king","gold"); k.cape("cloth_king",length=1.34,width=1.18,flare=.42); k.tabard("cloth_king",length=.78,width=.16); k.scarf("fur",r=.165,n=3); return k.finish("ReDiCenere")
ALL=dict(knight=knight,hollow=hollow,halberdier=halberdier,king=king)
