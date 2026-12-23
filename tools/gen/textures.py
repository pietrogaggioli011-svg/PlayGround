"""Texture PBR procedurali ripetibili: <nome>_a (albedo), _n (normale OpenGL), _orm (AO, ruvidità, metallo)."""
import sys, os, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as gf, map_coordinates, distance_transform_edt, maximum_filter
from scipy.spatial import cKDTree
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","cenere","assets","textures"); os.makedirs(OUT,exist_ok=True)
N=1024
Y,X=np.mgrid[0:N,0:N]/N
def noise(seed,beta=2.,lo=1,hi=512,ax=1.,ay=1.,n=N):
    r=np.random.default_rng(seed); f=np.fft.rfft2(r.normal(size=(n,n))); fy=np.fft.fftfreq(n)[:,None]*n*ax; fx=np.fft.rfftfreq(n)[None]*n*ay; k=np.hypot(fx,fy); k[0,0]=1
    a=k**(-beta/2)*(k>=lo)*(k<=hi); a[0,0]=0; g=np.fft.irfft2(f*a,s=(n,n)); g-=g.mean(); return g/(g.std()+1e-9)
n01=lambda a:np.clip(a*.2+.5,0,1)
def warp(img,s1,s2,amp,beta=3): dx,dy=noise(s1,beta,1,40)*amp,noise(s2,beta,1,40)*amp; return map_coordinates(img,[(Y*N+dy)%N,(X*N+dx)%N],order=1,mode="wrap")
def cells(seed,n,jit=1.,k=2,warpa=0):
    r=np.random.default_rng(seed); g=int(round(n**.5)); p=(np.stack(np.meshgrid(np.arange(g),np.arange(g)),-1).reshape(-1,2)+.5+(r.random((g*g,2))-.5)*jit)/g; m=len(p)
    q=np.concatenate([p+[i,j] for i in(-1,0,1) for j in(-1,0,1)]); xy=np.stack([X,Y],-1).reshape(-1,2)
    if warpa: xy=xy+np.stack([noise(seed+7,3,1,60).ravel(),noise(seed+8,3,1,60).ravel()],-1)*warpa
    d,i=cKDTree(q).query(xy,k=k,workers=2); return [d[:,j].reshape(N,N)*g for j in range(k)],(i[:,0]%m).reshape(N,N),m
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def normal(h,s): 
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*.5*s; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*.5*s; n=np.stack([-dx,dy,np.ones_like(h)],-1); return n/np.linalg.norm(n,axis=-1,keepdims=True)
def ao(h,r=(4,12,30),k=6.): return np.clip(1-sum(np.clip(gf(h,q,mode="wrap")-h,0,None) for q in r)*k/len(r),0.15,1)
def mix(a,b,t): return a*(1-t[...,None])+np.asarray(b)*t[...,None]
C=lambda *c:np.ones((N,N,3))*np.array(c)
def save(nm,alb,h,s,rough,metal=0.,aok=6.,a=None):
    q=lambda x:Image.fromarray((np.clip(x,0,1)*255+.5).astype(np.uint8))
    im=q(alb if a is None else np.dstack([alb,a])); im.save(f"{OUT}/{nm}_a.webp",quality=90,method=4)
    q(normal(h,s)*.5+.5).save(f"{OUT}/{nm}_n.webp",quality=92,method=4); q(np.stack([ao(h,k=aok),np.broadcast_to(rough,(N,N)),np.broadcast_to(metal,(N,N))],-1)).save(f"{OUT}/{nm}_orm.webp",quality=90,method=4); print(nm)
def blocks(seed,rows,cols,gap,round_=.02):
    r=np.random.default_rng(seed); wx=noise(seed+1,2.6,2,90)*.0022; wy=noise(seed+2,2.6,2,90)*.0022; xx=(X+wx)%1; yy=(Y+wy)%1
    hs=1+(r.random(rows)-.5)*.35; e=np.concatenate([[0],np.cumsum(hs/hs.sum())]); ri=np.clip(np.searchsorted(e,yy,side="right")-1,0,rows-1); D=np.minimum(yy-e[ri],e[ri+1]-yy); I=np.zeros((N,N),int)
    for k in range(rows):
        m=ri==k; c=cols+r.integers(-1,2); w=1+(r.random(c)-.5)*.6; f=np.concatenate([[0],np.cumsum(w/w.sum())]); u=(xx[m]+r.random())%1; ci=np.clip(np.searchsorted(f,u,side="right")-1,0,c-1); D[m]=np.minimum(D[m],np.minimum(u-f[ci],f[ci+1]-u)); I[m]=k*40+ci
    v=np.random.default_rng(seed+5).random(4000)[I]; v2=np.random.default_rng(seed+6).random(4000)[I]; return D,v,v2
def cracks(seed,n,w=.03,wa=.012):
    d,_,_=cells(seed,n,1.,2,wa); return 1-sm(0,w,d[1]-d[0])
def stone_col(seed,base,var=.10): 
    a=n01(noise(seed,2.2)); b=n01(noise(seed+1,1.4,8)); c=n01(noise(seed+2,3,1,20)); col=C(*base)*(1+var*2*(a-.5)[...,None]+var*(b-.5)[...,None]*1.6); return mix(col,np.array(base)*[1.12,1.02,.86],sm(.5,.8,c)*.5)
def stone_wall():
    D,v,v2=blocks(11,7,4,.004); chip=noise(21,1.8,6)*.0030; e=sm(.0045,.0150,D+chip); fine=noise(22,1.7,4); pits=sm(1.4,2.4,noise(23,1.0,30)); cr=cracks(24,22,.018,.02)*sm(.55,.9,v2)
    h=e*(.72+.20*v)+fine*.028*e-pits*.05*e-cr*.12*e+(1-e)*(.12+noise(25,1.2,20)*.03); col=stone_col(26,(.37,.355,.335))*(.74+.50*v)[...,None]; col=mix(col,(.17,.155,.14),(1-e)*.85); col=mix(col,(.10,.095,.09),cr*.7+pits*.4)
    st=sm(.45,.95,n01(noise(27,2.8,1,60,ax=1.,ay=.25))); col*=(1-.38*st)[...,None]; ms=sm(.62,.85,n01(noise(28,2.4))*.8+(1-e)*.22); col=mix(col,(.13,.155,.07),ms*.75)
    save("stone_wall",col,gf(h,.6,mode="wrap"),26,.80+.12*n01(fine)-.10*st+.08*ms,aok=3.5)
def stone_floor():
    D,v,v2=blocks(31,5,4,.004); chip=noise(41,2.,5)*.0035; e=sm(.003,.013,D+chip); fine=noise(42,2.0,3); cr=cracks(44,26,.022,.03)*sm(.45,.8,v2); wear=sm(.35,.75,n01(noise(47,3,1,12)))
    h=e*(.80+.10*v)+fine*.020*e-cr*.16*e+(1-e)*(.35+noise(45,1.2,20)*.05); col=stone_col(46,(.30,.29,.28))*(.70+.55*v)[...,None]; col=mix(col,(.12,.11,.10),np.clip((1-e)*.9+cr*.8,0,1)); col=mix(col,(.105,.125,.06),sm(.66,.9,n01(noise(48,2.4)))*(1-wear)*.7); col=mix(col,(.40,.385,.37),wear*.18*e)
    save("stone_floor",col,gf(h,.6,mode="wrap"),22,np.clip(.72+.15*n01(fine)-.30*wear*e,.25,1),aok=3.5)
def stone_trim():
    f=noise(51,2.1,2); p=sm(1.2,2.3,noise(52,1.,24)); cr=cracks(53,9,.012,.03)*.8; h=f*.05-p*.06-cr*.14+.6; tool=np.sin((Y+noise(57,3,1,20)*.004)*N*.16)*.012*sm(.4,.7,n01(noise(58,3,1,10))); col=stone_col(54,(.42,.40,.375),.12); st=sm(.45,.9,n01(noise(55,2.6,1,60,ax=1.,ay=.2))); col*=(1-.42*st)[...,None]; col=mix(col,(.12,.11,.10),np.clip(cr*.8+p*.5,0,1)); col=mix(col,(.14,.16,.08),sm(.7,.92,n01(noise(56,2.3)))*.6)
    save("stone_trim",col,h+tool,20,.78+.12*n01(f)-.1*st)
def rock():
    r=np.abs(noise(61,2.3,1,200)); r2=np.abs(noise(62,2.1,3)); d,i,m=cells(63,30,1.,2,.03); h=-(r*.22+r2*.10)+.35*sm(0,.5,d[1]-d[0])+noise(64,1.6,20)*.03; h=(h-h.min())/np.ptp(h); col=stone_col(65,(.27,.26,.255),.14)*(.45+.95*h)[...,None]; col=mix(col,(.11,.125,.06),sm(.62,.88,n01(noise(66,2.4)))*sm(.35,.7,h)*.8); save("rock",col,h,34,.84+.1*n01(noise(67,1.5,5)),aok=4)
def ground():
    f=noise(71,2.2,2); d,i,m=cells(72,1400,1.,2,.002); rs=np.random.default_rng(73).random(m)[i]; peb=sm(.42,.12,d[0]/(.35+.9*rs))*(rs>.55); d2,i2,m2=cells(74,170,1.,2,.004); r2=np.random.default_rng(75).random(m2)[i2]; st=sm(.40,.16,d2[0]/(.4+.8*r2))*(r2>.72)
    h=.35+f*.05+peb*.12+st*.28+noise(76,1.3,30)*.02; col=stone_col(77,(.165,.145,.125),.2); a=sm(.5,.8,n01(noise(78,2.6,1,60))); col=mix(col,(.27,.26,.25),a*.65); g=stone_col(79,(.29,.275,.26)); t=np.clip(peb*.8+st,0,1); col=col*(1-t[...,None])+g*(.6+.6*rs)[...,None]*t[...,None]; save("ground",col,gf(h,.7,mode="wrap"),24,.93-.12*t,aok=3.5)
def scratches(seed,n,l=(40,260),w=1):
    r=np.random.default_rng(seed); a=np.zeros((N,N),np.float32)
    for _ in range(n):
        x,y=r.random(2)*N; t=r.random()*np.pi; L=r.uniform(*l); k=r.normal()*.002; s=np.arange(0,L,.6); xs=(x+np.cos(t+k*s)*s).astype(int)%N; ys=(y+np.sin(t+k*s)*s).astype(int)%N; a[ys,xs]=np.maximum(a[ys,xs],r.random()*np.sin(s/L*np.pi))
    return gf(a,.6*w,mode="wrap")*1.6
def metal():
    s=scratches(81,900); s2=scratches(82,120,(100,500),1.5); f=noise(83,1.8,3); dn=noise(84,2.6,4,40); h=.5+dn*.018-s*.05-s2*.08+f*.004; gr=sm(.5,.9,n01(noise(85,2.2)))
    col=C(.60,.595,.585)*(1+.10*(n01(f)-.5)[...,None]); col=mix(col,(.24,.215,.19),gr*.70); col=mix(col,(.78,.78,.77),np.clip(s*.5+s2*.6,0,1)); save("metal",col,h,12,np.clip(.30+.30*gr+.10*n01(noise(86,1.6,2))+.12*(s+s2),.12,1),np.clip(1-.45*gr,0,1),aok=2)
def rust():
    a=n01(noise(91,2.,2)); b=n01(noise(92,1.5,8)); k=sm(.38,.62,a); h=.5+k*.10+noise(93,1.4,10)*.03*k-scratches(94,300)*.04*(1-k); col=mix(C(.30,.285,.27),(.20,.090,.042),k); col=mix(col,(.34,.155,.060),k*sm(.5,.8,b)); col=mix(col,(.085,.052,.038),k*sm(.55,.25,b)); save("rust",col,h,18,.50+.42*k,np.clip(1-.85*k,0,1))
def leather():
    d,i,m=cells(101,2600,1.,2,.004); cre=sm(0,.34,d[1]-d[0]); w=np.abs(noise(102,2.4,2,80)); h=.4+cre*.10-np.exp(-w*9)*.16+noise(103,1.6,8)*.02; col=stone_col(104,(.150,.088,.052),.22)*(.72+.4*cre)[...,None]; wr=sm(.55,.85,n01(noise(105,2.4))); col=mix(col,(.27,.18,.12),wr*.4); save("leather",col,h,16,.62-.14*wr+.1*(1-cre))
def cloth():
    n=96; u,v=X*n,Y*n; q=((np.floor(u)+np.floor(v))%2); th=np.where(q>0,np.abs(np.sin(u*np.pi)),np.abs(np.sin(v*np.pi)))**.6; f=noise(111,1.6,20); fold=noise(112,3,1,14,ay=.3); h=.4+th*.10+f*.012+fold*.035; col=C(.78,.78,.78)*(.55+.45*th)[...,None]*(1+.18*(n01(noise(113,2.2))-.5)[...,None]*2); d=sm(.5,.85,n01(noise(114,2.5,1,80))); col=mix(col,(.30,.27,.24),d*.6); save("cloth",col,h,13,.90+.06*n01(f))
def mail():
    n=44; h=np.zeros((N,N)); 
    for oy,ox,sg in((0,0,1),(.5,.5,-1)):
        u=(X*n+ox)%1-.5; v=(Y*n*1.0+oy)%1-.5; r=np.hypot(u,v*1.0); ring=np.clip(1-((r-.40)/.115)**2,0,1)**.5; h=np.maximum(h,ring*(.78+.22*sg*np.sin(np.arctan2(v,u)*1.)))
    g=n01(noise(121,2.)); col=C(.44,.435,.43)*(.12+.88*sm(.1,.8,h))[...,None]; col=mix(col,(.22,.13,.085),sm(.6,.9,g)*.55); save("mail",col,h,7,.38+.32*g,np.clip(sm(.05,.35,h),0,1)*.95,aok=3)
def wood():
    g=noise(131,2.2,1,400,ax=1.6,ay=.06); k=noise(132,2.,2,300,ax=2.6,ay=.05); pl=6; u=X*pl; fr=u%1; e=sm(0,.035,np.minimum(fr,1-fr)); v=np.random.default_rng(133).random(pl)[np.floor(u).astype(int)%pl]; cr=sm(1.3,2.2,k); h=.5*e+.10*v+g*.035-cr*.10; col=stone_col(134,(.185,.125,.082),.12)*(.75+.4*v)[...,None]*(1+.16*g)[...,None]; col=mix(col,(.05,.035,.025),np.clip(cr*.8+(1-e),0,1)); col=mix(col,(.27,.25,.225),sm(.5,.85,n01(noise(135,2.4)))*.45); save("wood",col,h,22,.80+.1*n01(g))
def bark():
    r=np.abs(noise(141,2.1,2,300,ax=1.5,ay=.35)); h=np.clip(r*.42,0,1)**.8+noise(142,1.5,10)*.03; col=stone_col(143,(.155,.135,.12),.15)*(.35+1.0*np.clip(h,0,1))[...,None]; save("bark",col,h,26,.93,aok=4)
def skin():
    d,i,m=cells(151,5200,1.,2,.003); por=sm(0,.5,d[1]-d[0]); v=np.abs(noise(152,2.6,2,60)); vein=np.exp(-v*10); w=np.abs(noise(153,2.2,4,140,ax=.5,ay=1.4)); wr=np.exp(-w*7); h=.4+por*.025-wr*.07+vein*.05+noise(154,2.2,3)*.02; col=stone_col(155,(.36,.285,.225),.16); col=mix(col,(.21,.155,.145),vein*.45+wr*.35); col=mix(col,(.17,.12,.10),sm(.6,.88,n01(noise(156,2.3)))*.7); col=mix(col,(.43,.37,.29),sm(.65,.9,n01(noise(157,2.5)))*.4); save("skin",col,h,17,.56+.16*n01(noise(158,1.8,4)))
def fur():
    g=warp(noise(161,1.4,8,500,ax=1.,ay=.10),162,163,14); cl=noise(164,2.2,3,60,ay=.4); h=.5+g*.10+cl*.08; col=stone_col(165,(.17,.155,.145),.2)*(.55+.45*n01(g)*1.6)[...,None]; save("fur",col,h,18,.95)
def glass():
    """Vetrata gotica: piombo e tessere; canale A = maschera del vetro."""
    d,i,m=cells(171,190,.9,2,.004); lead=sm(.05,.10,d[1]-d[0]); r=np.random.default_rng(172); pal=np.array([(.55,.07,.04),(.08,.14,.42),(.70,.42,.08),(.07,.26,.16),(.42,.10,.26),(.62,.52,.34)]); cx,cy=X-.5,Y-.5; rad=np.hypot(cx,cy); an=np.arctan2(cy,cx); ring=np.zeros((N,N),bool)
    for q in(.12,.24,.36,.47): ring|=np.abs(rad-q)<.006
    sp=(np.abs(((an/(2*np.pi)*12)%1)-.5)>.485)&(rad>.12)&(rad<.47); lead=lead*(~ring)*(~sp); zone=(np.digitize(rad,[.12,.24,.36,.47])+np.floor(an/(2*np.pi)*12).astype(int)*(rad>.12))%6; t=pal[(zone+(r.random(m)[i]>.72))%6]*(.6+.7*r.random(m)[i])[...,None]; t*=(1+.3*(n01(noise(173,2.2))-.5)*2)[...,None]; col=mix(C(.03,.03,.035),t,lead) if False else t*lead[...,None]+.03*(1-lead[...,None]); save("glass",col,lead*.1+noise(174,2.4,3)*.01,16,.25+.5*(1-lead),a=lead)
ALL=[stone_wall,stone_floor,stone_trim,rock,ground,metal,rust,leather,cloth,mail,wood,bark,skin,fur,glass]
def fx():
    P=lambda a,n:Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).save(f"{OUT}/{n}.png",optimize=True); M=256; y,x=np.mgrid[0:M,0:M]/(M-1)*2-1; r=np.hypot(x,y)
    ns=lambda s,b=2.,lo=1,hi=64:n01(noise(s,b,lo,hi,n=512))
    P(np.stack([ns(1,2.4,2),ns(2,2.,4),ns(3,1.6,8),ns(4,3,1)],-1),"fx_noise")
    d=np.clip(1-r,0,1); w=np.ones((M,M,4)); w[...,3]=d**1.8; P(w,"fx_soft"); w[...,3]=np.clip(np.exp(-(r*6)**2)+.35*np.exp(-(r*2.4)**2)-.01,0,1)*(r<1); P(w,"fx_glow")
    w=np.ones((M,M,4)); w[...,3]=np.exp(-(x*14)**2)*np.clip(1-np.abs(y),0,1)**.7; P(w,"fx_streak")
    A=np.ones((512,512,4)); 
    for q in range(4):
        n=n01(noise(20+q,2.3,1,60,n=256)); n2=n01(noise(40+q,1.6,4,90,n=256)); a=sm(.18,.75,n*.75+n2*.35)*np.clip(1-r**2.2,0,1)**1.4; oy,ox=(q//2)*256,(q%2)*256; A[oy:oy+256,ox:ox+256,3]=a; A[oy:oy+256,ox:ox+256,:3]=(.65+.35*n)[...,None]
    P(A,"fx_smoke")
    B=np.ones((1024,1024,4)); r_=np.random.default_rng(5)
    for q in range(4):
        m=np.zeros((512,512)); yy,xx=np.mgrid[0:512,0:512]
        for _ in range(90):
            t=r_.random()*6.283; dd=abs(r_.normal())*95; s=max(3,r_.exponential(9)*(1.5 if dd<60 else .8)); cx,cy=256+np.cos(t)*dd,256+np.sin(t)*dd; el=1+dd/90; dx,dy=xx-cx,yy-cy; u=(dx*np.cos(t)+dy*np.sin(t))/el; v=-dx*np.sin(t)+dy*np.cos(t); m+=np.exp(-(u*u+v*v)/(2*s*s))
        a=sm(.45,.65,m+.12*noise(60+q,2,3,60,n=512)); oy,ox=(q//2)*512,(q%2)*512; B[oy:oy+512,ox:ox+512,3]=a; B[oy:oy+512,ox:ox+512,:3]=(.55+.45*sm(.5,1.6,m))[...,None]
    P(B,"fx_blood")
    y5,x5=np.mgrid[0:512,0:512]/511*2-1; r5=np.hypot(x5,y5); an=np.arctan2(y5,x5); s=np.ones((512,512,4)); n5=n01(noise(80,2.2,2,90,n=512)); s[...,3]=sm(.95,.25,r5+.5*(n5-.5))*(.6+.6*n5); s[...,:3]=.02; P(s,"fx_scorch")
    d,i,m=cells(83,48,1.,2,.03); c=np.exp(-(d[1]-d[0])*20); P(gf(c,1,mode="wrap")[::2,::2],"fx_cracks")
    # ciuffo d'erba secca
    G=np.zeros((512,512,4)); r_=np.random.default_rng(9)
    for k in range(70):
        x0=256+r_.normal()*70; L=r_.uniform(180,480); b=r_.normal()*150; wd=r_.uniform(3,6.5); c=np.array([.34,.30,.19])*r_.uniform(.5,1.25)
        for t in np.linspace(0,1,int(L)):
            yy=511-t*L*(1-.12*abs(b)/200*t); xx=x0+b*t*t; w=wd*(1-t)**.7+.4
            if not 8<xx<504: continue
            a0,a1=int(max(0,xx-w)),int(min(511,xx+w)); G[int(yy),a0:a1+1,:3]=c*(.55+.6*t); G[int(yy),a0:a1+1,3]=1
    G[...,:3]=np.where(G[...,3:]>0,G[...,:3],np.array([.17,.15,.10])); P(G,"grass"); print("fx")
def fx_fix():
    """Alfa radiale per crepe e macchie di sangue (bordi sempre trasparenti)."""
    import os
    for n in("fx_cracks","fx_blood"):
        f=os.path.join(OUT,n+".png"); a=np.array(Image.open(f)).astype(float); y,x=np.mgrid[-1:1:512j,-1:1:512j]; r=np.hypot(x,y)
        if n=="fx_cracks":
            if a.ndim==2: a=np.dstack([np.full_like(a,255)]*3+[a*np.clip((1-r)*3,0,1)])
        else: a[...,3]*=np.tile(np.clip((1-np.maximum(abs(x),abs(y)))*7,0,1)*np.clip((1.05-r)*5,0,1),(2,2))
        Image.fromarray(a.astype(np.uint8)).save(f)
if __name__=="__main__":
    w=sys.argv[1:]; 
    for f in ALL+[fx]:
        if f.__name__ in w:
            f()
            if f is fx: fx_fix()
