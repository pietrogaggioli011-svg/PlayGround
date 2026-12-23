"""Sintesi di tutti gli effetti sonori e delle musiche (nessun campione esterno)."""
import os, sys, numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
import subprocess, tempfile
SR=44100; OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","cenere","assets","audio"); os.makedirs(OUT,exist_ok=True)
R=np.random.default_rng(7); T=lambda d:np.arange(int(d*SR))/SR
def flt(x,k,f,o=2): return sosfilt(butter(o,np.clip(np.array(f)/(SR/2),1e-4,.99),k,output="sos"),x,axis=0)
lp=lambda x,f,o=2:flt(x,"low",f,o); hp=lambda x,f,o=2:flt(x,"high",f,o); bp=lambda x,a,b,o=2:flt(x,"band",[a,b],o)
wn=lambda d:R.normal(size=int(d*SR)); 
def env(d,a,dec,p=1.): t=T(d); return np.minimum(t/max(a,1e-4),1)*np.exp(-np.maximum(t-a,0)/dec)**p
def pad(x,d): n=int(d*SR); return np.pad(x,(0,max(0,n-len(x))))[:n]
def mix(d,*xs):
    o=np.zeros(int(d*SR))
    for t,x,g in xs: i=int(t*SR); n=min(len(x),len(o)-i); o[i:i+n]+=x[:n]*g
    return o
def ir(d,bright=6000,pre=.012,seed=1,st=True):
    r=np.random.default_rng(seed); n=int(d*SR); t=np.arange(n)/SR; out=[]
    for c in range(2 if st else 1): x=r.normal(size=n)*np.exp(-6.9*t/d); x=lp(x,bright)*.6+lp(x,bright*.3)*.8; x[:int(pre*SR)]=0; out.append(x/np.sqrt((x**2).sum()))
    return np.stack(out,1)
def rev(x,d=1.4,wet=.25,bright=5000,seed=1,tail=None):
    if x.ndim==1: x=np.stack([x,x],1)
    n=len(x)+int((tail if tail is not None else d)*SR); h=ir(d,bright,seed=seed); w=np.stack([fftconvolve(x[:,c],h[:,c]) for c in(0,1)],1); w=w[:n]; o=np.zeros((n,2)); o[:len(x)]+=x; o[:len(w)]+=w*wet*3; return o
def save(n,x,peak=.89,loop=False,fade=.01):
    x=np.asarray(x,float); 
    if not loop: f=int(fade*SR); x[-f:]*=(np.linspace(1,0,f)[:,None] if x.ndim==2 else np.linspace(1,0,f))
    x=x/np.abs(x).max()*peak; w=tempfile.mktemp(suffix=".wav"); wavfile.write(w,SR,(x*32767).astype(np.int16)); subprocess.run(["ffmpeg","-y","-loglevel","error","-i",w,"-c:a","libvorbis","-q:a","5",f"{OUT}/{n}.ogg"],check=True); os.remove(w); print(n,round(len(x)/SR,2))
def modal(d,f0,ratios,decs,amps,det=.003):
    t=T(d); return sum(a*np.sin(2*np.pi*f0*r*(1+R.normal()*det)*t+R.random()*6)*np.exp(-t/q) for r,q,a in zip(ratios,decs,amps))
def loopx(x,cf=1.):  # dissolvenza incrociata per loop senza stacco
    n=int(cf*SR); a=x[:n]; b=x[-n:]; w=np.linspace(0,1,n); w=w[:,None] if x.ndim==2 else w; y=x[:-n].copy(); y[:n]=a*np.sqrt(w)+b*np.sqrt(1-w); return y

def sfx():
    for k in range(3): # sibilo della lama
        d=.42; t=T(d); c=.15+.03*k; e=np.exp(-((t-c)/.062)**2); n=wn(d); f=sum(bp(n,q*.75,q*1.3)*np.exp(-((t-c)/(.05+.02*j))**2)*g for j,(q,g) in enumerate(((620+90*k,1.),(1500+150*k,.6),(3400,.22)))); save(f"swing{k+1}",rev(f*(.4+e),.5,.12),.7)
    for k in range(2):
        d=.75; t=T(d); c=.26; n=wn(d); f=bp(n,120,420)*np.exp(-((t-c)/.13)**2)*1.7+bp(n,480,1300)*np.exp(-((t-c)/.09)**2)*.8+np.sin(2*np.pi*(70+20*k)*t)*np.exp(-((t-c)/.12)**2)*.25; save(f"swing_heavy{k+1}",rev(f,.7,.16),.85)
    for k in range(3): # carne
        d=.5; t=T(d); th=np.sin(2*np.pi*(95*np.exp(-t*16)+48)*t)*np.exp(-t/.07); sq=bp(wn(d),350+60*k,1900)*env(d,.002,.035); wet=lp(bp(wn(d),700,3600)*(np.abs(lp(wn(d),45))*14)*env(d,.012,.085),4000); sl=hp(wn(d),4500)*env(d,.001,.012)*.5; save(f"hit_flesh{k+1}",rev(th*1.2+sq*.8+wet*.8+sl,.5,.10))
    MR=[1,1.483,2.09,2.756,3.52,4.31,5.404,6.82,8.93]
    for k in range(3): # metallo contro metallo
        d=1.1; f0=(880,1040,760)[k]; m=modal(d,f0,MR,[.30,.25,.22,.18,.15,.12,.09,.06,.04],[.6,1,.8,.9,.6,.6,.5,.4,.3]); c=hp(wn(d),2500)*env(d,.0005,.010); th=np.sin(2*np.pi*130*T(d))*env(d,.001,.05); save(f"hit_metal{k+1}",rev(m*.45+c*.9+th*.8,1.,.18))
    for k in range(2):
        d=.9; m=modal(d,(310,268)[k],MR,[.12,.13,.11,.09,.07,.05,.04,.03,.02],[1,.9,.8,.7,.5,.4,.3,.2,.1]); th=np.sin(2*np.pi*(80*np.exp(-T(d)*9)+52)*T(d))*env(d,.001,.10); c=bp(wn(d),500,3500)*env(d,.0005,.016); save(f"block{k+1}",rev(m*.5+th*1.4+c*.9,.8,.18))
    d=2.2; m=modal(d,1370,MR,[.75,.6,.6,.45,.4,.3,.2,.12,.08],[1,.9,.8,.8,.7,.5,.4,.3,.2],.001); c=hp(wn(d),3000)*env(d,.0004,.012)*1.4; bo=np.sin(2*np.pi*(150*np.exp(-T(d)*10)+45)*T(d))*env(d,.001,.20); save("parry",rev(m*.5+c+bo*1.1,2.,.28,8000))
    d=1.8; t=T(d); bo=np.sin(2*np.pi*(120*np.exp(-t*7)+38)*t)*env(d,.001,.35); sq=bp(wn(d),300,2600)*env(d,.002,.06); wet=bp(wn(d),500,2500)*np.abs(lp(wn(d),30))*18*np.exp(-((t-.55)/.13)**2); save("riposte",rev(bo*1.5+sq+wet*.6+modal(d,520,MR,[.2]*9,[.5]*9)*.12,1.4,.22))
    for k in range(4): # passi sulla pietra in armatura
        d=.34; heel=lp(wn(d),420)*env(d,.001,.022)*2.2; toe=mix(d,(.055,bp(wn(d),700,3800)*env(d,.002,.016),.55)); jing=modal(d,2300+300*k,[1,1.31,1.77,2.2],[.035,.03,.025,.02],[.5,.5,.4,.3])*env(d,.004,.05); gr=bp(wn(d),1800,6000)*env(d,.01,.030)*.25; save(f"step{k+1}",rev(heel+toe+jing*.13+gr,.6,.14),.62)
    for k in range(3): d=.3; save(f"step_dirt{k+1}",rev(lp(wn(d),300)*env(d,.002,.030)*2+bp(wn(d),900,5000)*np.abs(lp(wn(d),90))*9*env(d,.006,.045)*.6,.3,.05),.5)
    d=.85; t=T(d); cl=bp(wn(d),250,1600)*(np.exp(-((t-.12)/.07)**2)+.8*np.exp(-((t-.42)/.10)**2)); th=np.sin(2*np.pi*62*t)*(np.exp(-((t-.20)/.05)**2)+.7*np.exp(-((t-.46)/.05)**2)); j=sum(mix(d,(q,modal(.25,1900+R.random()*1600,[1,1.4,1.9],[.05,.04,.03],[1,.8,.6]),.10)) for q in(.08,.14,.21,.30,.40,.47,.55)); save("roll",rev(cl+th*1.3+j,.5,.12),.75)
    d=1.3; t=T(d); gl=sum(mix(d,(.18+.19*q,np.sin(2*np.pi*(260+160*T(.16)/.16+q*18)*T(.16))*np.sin(np.pi*T(.16)/.16)**2,.8)) for q in range(4)); cork=mix(d,(0,bp(wn(.06),600,2600)*env(.06,.001,.01),1.)); save("drink",rev(gl*.7+cork+bp(wn(d),2000,5000)*.02,.4,.1),.6)
    d=2.2; t=T(d); ch=sum(np.sin(2*np.pi*f*t+R.random()*6)*np.exp(-((t-.25-.09*i)/.6)**2) for i,f in enumerate((392,523.25,587.33,783.99,1046.5))); sh=hp(wn(d),5000)*np.exp(-((t-.5)/.4)**2)*.15; save("heal",rev(ch*.4+sh,2.4,.4,9000),.5)
    d=2.6; t=T(d); whoosh=bp(wn(d),150,900)*np.exp(-((t-.30)/.18)**2)*2; bo=np.sin(2*np.pi*(90*np.exp(-t*5)+36)*t)*np.exp(-np.maximum(t-.25,0)/.5)*(t>.25); ch=sum(np.sin(2*np.pi*f*t)*np.minimum(np.maximum(t-.3,0)/.3,1)*np.exp(-np.maximum(t-.3,0)/1.) for f in(146.83,220,293.66,440,587.33)); save("bonfire_lit",rev(whoosh+bo*1.4+ch*.32,2.8,.4),.85)
    d=9.; x=lp(wn(d),260)*.55*(1+.4*lp(wn(d),2)*90/3); cr=np.zeros(int(d*SR))
    for _ in range(150): q=R.random()*(d-.1); y=hp(wn(.05),900+R.random()*2500)*env(.05,.0004,.002+R.random()*.008)*R.random()**2.2*2.4; i=int(q*SR); cr[i:i+len(y)]+=y
    save("fire_loop",loopx(rev(x*.7+cr,.4,.06,tail=0),1.),.6,True)
    d=16.; w=wn(d); lf=lambda s,f:lp(np.random.default_rng(s).normal(size=int(d*SR)),f)*np.sqrt(SR/f)*.5; a=bp(w,130,460)*(1+.6*np.clip(lf(1,.25),-1.4,2)); b=bp(wn(d),480,900)*np.clip(lf(2,.3),0,2)*.5; st=np.stack([a+b,bp(wn(d),130,460)*(1+.6*np.clip(lf(3,.25),-1.4,2))+b*.7],1); save("wind_loop",loopx(rev(st,2.,.2,2500,tail=0),2.),.55,True)
    d=5.; t=T(d); BR=[.5,1,1.19,1.5,2,2.52,2.66,3.01,4.1]; b=modal(d,130.8,BR,[3.,2.6,1.9,1.4,1.2,.9,.7,.5,.3],[.6,1,.8,.4,.7,.3,.3,.25,.2],.0008); save("bell",rev(b+hp(wn(d),2000)*env(d,.001,.02)*.2,4.,.4,3500),.75)
    d=4.5; t=T(d); dr=sum(np.sin(2*np.pi*f*(1-.02*t)*t+R.random()*6)*g for f,g in((55,1),(58.27,.7),(82.4,.6),(110,.5),(116.5,.4),(164.8,.25)))*np.minimum(t/.05,1)*np.exp(-t/1.8); bo=np.sin(2*np.pi*(70*np.exp(-t*3)+28)*t)*np.exp(-t/.9)*1.8; save("death",rev(np.tanh(dr*.8)+bo+lp(wn(d),500)*np.exp(-t/.5)*.5,4.,.45,2500),.9)
    d=6.; t=T(d); ch=sum(np.sin(2*np.pi*f*t*(1+.0015*np.sin(2*np.pi*4.6*t+i)))*g*np.minimum(np.maximum(t-i*.06,0)/.35,1)*np.exp(-np.maximum(t-.7,0)/2.2) for i,(f,g) in enumerate(((73.42,1.),(146.83,.9),(220,.8),(293.66,.8),(369.99,.7),(440,.6),(587.33,.5),(739.99,.35)))); save("victory",rev(ch*.5+modal(d,146.8,BR,[2.5]*9,[.3]*9)*.5,4.5,.5,5000),.85)
    def growl(d,f0,seed,shape):
        t=T(d); r=np.random.default_rng(seed); f=f0*(1+.10*lp(r.normal(size=len(t)),9)*30+shape(t/d)); ph=2*np.pi*np.cumsum(f)/SR; s=sum(np.sin(ph*k+r.random())/k**.8 for k in range(1,26)); s*=1+.75*np.sin(ph*.5)+.4*lp(r.normal(size=len(t)),60)*8; n=r.normal(size=len(t)); v=sum(bp(s,a,b)*g for a,b,g in((180,420,1.5),(520,900,1.2),(1100,1700,.7),(2300,3200,.35)))+bp(n,500,3000)*.5; return np.tanh(v*.8)*np.sin(np.pi*np.clip(t/d,0,1))**.45
    save("roar",rev(growl(2.6,62,3,lambda u:.5*np.sin(np.pi*u))+np.sin(2*np.pi*36*T(2.6))*.5*np.sin(np.pi*T(2.6)/2.6),3.,.42,3500),.95)
    for k in range(2): save(f"boss_grunt{k+1}",rev(growl(.75,70+12*k,10+k,lambda u:.35*(1-u)),1.4,.25,3500),.8); save(f"hollow_grunt{k+1}",rev(growl(.55,112+16*k,20+k,lambda u:.4*np.sin(np.pi*u)),.8,.15,4500),.6)
    save("hollow_death",rev(growl(1.3,120,31,lambda u:.35-.7*u),1.4,.25,4000),.6); save("player_hurt",rev(growl(.34,128,41,lambda u:.5*(1-u)),.5,.1,4500),.5)
    d=2.6; t=T(d); ex=lp(wn(d),700)*np.exp(-t/.28)*2.2+lp(wn(d),180)*np.exp(-t/.7)*2.6; bo=np.sin(2*np.pi*(110*np.exp(-t*9)+30)*t)*np.exp(-t/.5)*1.6; deb=sum(mix(d,(.1+R.random()*.9,bp(wn(.12),300,2600)*env(.12,.001,.02),.35*R.random())) for _ in range(26)); save("slam",rev(np.tanh(ex*1.4+bo)+deb,1.8,.25,3500),.95)
    d=2.; t=T(d); f=bp(wn(d),90,700)*(np.minimum(t/.08,1)*np.exp(-t/.45))*2.4+hp(bp(wn(d),700,4000)*np.abs(lp(wn(d),70))*9,700)*np.exp(-t/.4)*.5; save("fire_burst",rev(np.tanh(f*1.2)+np.sin(2*np.pi*46*t)*np.exp(-t/.3)*.7,1.2,.2),.85)
    d=1.5; t=T(d); g=sum(np.sin(2*np.pi*(f*(1+.35*t/d))*t+i)*np.exp(-((t-.35-.07*i)/.28)**2) for i,f in enumerate((660,880,990,1320,1760))); save("souls",rev(g*.3+bp(wn(d),1500,6000)*np.exp(-((t-.5)/.35)**2)*.22,2.,.42,8000),.42)
    d=2.4; t=T(d); save("fog_gate",rev(bp(wn(d),200,1400)*np.sin(np.pi*t/d)**2*1.2+sum(np.sin(2*np.pi*f*t+3*np.sin(t*2+f)) for f in(98,147,196.5))*np.sin(np.pi*t/d)**2*.35,3.,.5,4000),.6)
    d=2.2; t=T(d); st=np.abs(lp(wn(d),26))*26; save("door",rev((lp(wn(d),240)*2.4+bp(wn(d),260,900)*.8)*st*np.minimum(t/.1,1)*np.exp(-np.maximum(t-1.5,0)/.15)+mix(d,(1.75,np.sin(2*np.pi*48*T(.4))*env(.4,.002,.12),2.)),1.6,.25,3000),.8)
    d=.09; save("ui_move",modal(d,1300,[1,2.4],[.012,.008],[1,.4])+bp(wn(d),2000,6000)*env(d,.0005,.004)*.4,.25); d=.6; save("ui_ok",rev(modal(d,523.25,[1,1.5,2,3],[.16,.14,.10,.06],[1,.7,.5,.3]),1.2,.3),.4); d=.3; save("ui_no",modal(d,155,[1,1.06,2.1],[.07,.07,.04],[1,.9,.4]),.35)
    d=1.6; save("level_up",rev(sum(mix(d,(.10*i,modal(1.,f,[1,2,3.01],[.4,.25,.12],[1,.4,.2]),.6)) for i,f in enumerate((293.66,369.99,440,587.33,739.99))),2.6,.4,8000),.6)
    d=.5; save("land",rev(np.sin(2*np.pi*(90*np.exp(-T(d)*14)+44)*T(d))*env(d,.001,.08)*1.5+bp(wn(d),200,2200)*env(d,.002,.04),.5,.12),.7)

# ---------------------------------------------------------------- MUSICA
mf=lambda m:440*2**((m-69)/12)
def choir(m,d,att=.7,rel=1.,seed=0,vow=0,vib=5.):
    r=np.random.default_rng(seed+int(m*10)); L=d+rel; t=T(L); o=np.zeros((len(t),2)); F=(((560,900,1.),(820,1300,.55),(2400,3000,.22)),((300,520,1.),(680,1000,.7),(2100,2800,.16)))[vow]
    for v in range(5):
        f=mf(m)*(1+r.normal()*.0035); ph=2*np.pi*np.cumsum(f*(1+.0055*np.sin(2*np.pi*(vib+r.normal()*.4)*t+r.random()*6)*np.minimum(t/1.2,1)))/SR; s=sum(np.sin(ph*k+r.random()*6)/k**1.05 for k in range(1,min(18,int(9000/f))+1)); s=sum(bp(s,a,b)*g for a,b,g in F)+lp(s,500)*.35; p=.5+.4*(v/4-.5)*2*.8; o+=s[:,None]*np.array([[np.cos(p*1.57),np.sin(p*1.57)]])
    e=np.minimum(t/att,1)**1.5*np.clip((L-t)/rel,0,1)**1.3; return o*e[:,None]*.2
def strings(m,d,att=.12,rel=.35,seed=0,tre=0,bright=2600):
    r=np.random.default_rng(seed+int(m*7)); L=d+rel; t=T(L); o=np.zeros((len(t),2))
    for v in range(5):
        f=mf(m)*(1+r.normal()*.0022); ph=np.cumsum(f*(1+.0035*np.sin(2*np.pi*5.3*t+r.random()*6)))/SR; s=2*((ph+r.random())%1)-1; p=.5+.35*(v/2-1); o+=s[:,None]*np.array([[np.cos(p*1.57),np.sin(p*1.57)]])
    o=lp(o,min(bright,mf(m)*9)); o=o-lp(o,mf(m)*.6)*.6
    if tre: o*=(.55+.45*np.sin(2*np.pi*tre*t))[:,None]
    return o*(np.minimum(t/att,1)*np.clip((L-t)/rel,0,1))[:,None]*.16
def brass(m,d,att=.06,rel=.3,seed=0):
    L=d+rel; t=T(L); r=np.random.default_rng(seed+int(m)); o=0; e=np.minimum(t/att,1)*(.72+.28*np.exp(-t/.25))*np.clip((L-t)/rel,0,1)
    for v in range(3): ph=2*np.pi*np.cumsum(mf(m)*(1+r.normal()*.002)*(1+.002*np.sin(2*np.pi*5*t)))/SR; o=o+sum(np.sin(ph*k+r.random())*(k**-.75)*np.exp(-k*(.10+.22*(1-e))) for k in range(1,16))
    return np.stack([o,o],1)*e[:,None]*.11
def drum(f=52,d=1.4,dec=.42,n=.5): t=T(d); x=np.sin(2*np.pi*(f*1.7*np.exp(-t*20)+f)*t)*np.exp(-t/dec)*1.5+lp(wn(d),420)*np.exp(-t/.07)*n*3+bp(wn(d),700,2500)*np.exp(-t/.02)*n*.7; return np.stack([x,x],1)*.6
def anvil(): x=modal(1.4,620,[1,1.48,2.1,2.76,3.5,4.3],[.4,.35,.3,.2,.15,.1],[1,.8,.8,.6,.5,.3]); return np.stack([x*.8,x],1)*.10
class Track:
    def __init__(s,d): s.x=np.zeros((int(d*SR)+SR*8,2)); s.d=d
    def a(s,t,y,g=1.): i=int(t*SR); n=min(len(y),len(s.x)-i); s.x[i:i+n]+=y[:n]*g
    def out(s,name,rt=3.2,wet=.34,peak=.8,loop=True):
        y=rev(s.x,rt,wet,4200,seed=9,tail=0); n=int(s.d*SR)
        if loop: y[:len(y)-n]+=y[n:]; y=y[:n]
        rms=np.sqrt((y**2).mean()); y=np.tanh(y/rms*.22)*1.0; save(name,y,peak,True)
def m_boss():
    bpm=132; b=60/bpm; bar=b*4; prog=[38,38,34,33, 38,41,36,33, 43,43,38,38, 34,36,38,33]; ch={38:(62,65,69),34:(62,65,70),33:(61,64,69),41:(60,65,69),36:(60,64,67),43:(62,67,70)}; tr=Track(bar*32)
    ost=[0,0,12,0,0,7,0,8, 0,0,12,0,3,0,7,2]; mel=[(0,74,2),(2,77,1),(3,76,1),(4,74,3),(7,72,1),(8,70,2),(10,72,1),(11,74,1),(12,73,4),(16,74,2),(18,81,2),(20,79,2),(22,77,2),(24,76,3),(27,72,1),(28,73,4)]
    for B in range(32):
        r=prog[B%16]; t0=B*bar; hi=B>=16
        for i in range(16):
            n=r+ost[i]; tr.a(t0+i*b/4,strings(n,b/4*.8,.012,.07,seed=i,bright=2200),1.5 if i%4==0 else .95)
        tr.a(t0,strings(r-12,bar*.95,.05,.2,seed=B),1.1); tr.a(t0,brass(r,bar*.45,.05,.3,B),1.1 if B%2==0 else .8)
        if B%4==3: tr.a(t0+b*2,brass(r+7,b*1.8,.05,.3,B),1.); tr.a(t0+b*2,brass(r+12,b*1.8,.05,.3,B),.8)
        if B>=4 or B>=0:
            for n in ch[r]: tr.a(t0,choir(n,bar*.92,.16,.5,seed=B,vow=B%2),(.75 if hi else .5))
        for p,g in((0,1.),(1.5,.6),(2,.85),(3,.55),(3.5,.7)): tr.a(t0+p*b,drum(50 if p in(0,2) else 66),.9*g)
        if B%2==1: tr.a(t0+b*2,anvil(),1.)
        if B%8==7:
            for i in range(8): tr.a(t0+b*2+i*b/4,drum(58+i*3,.5,.14),.35+.07*i)
    for rep in(16,24):
        for p,n,d in mel: 
            if p<32: tr.a(rep*bar+p*b,choir(n,d*b*.95,.09,.4,seed=p,vow=0),1.25); tr.a(rep*bar+p*b,strings(n,d*b*.95,.06,.25,seed=p),.8)
    for p,n,d in mel: tr.a(8*bar+p*b,brass(n-12,d*b*.92,.05,.25,p),1.1)
    tr.out("music_boss",2.6,.26,.85)
def m_amb():
    tr=Track(72.); c=[(38,45,57,62,65),(34,46,58,62,65),(36,43,55,60,67),(33,45,57,61,64)]*2; r=np.random.default_rng(3)
    for i,ns in enumerate(c):
        t=i*9.
        for k,n in enumerate(ns): tr.a(t+k*.25,strings(n,8.2,2.6,3.2,seed=i*9+k,bright=900),.55 if n<50 else .32)
        if i%2: 
            for n in ns[2:]: tr.a(t+1,choir(n,6.5,2.5,2.8,seed=i,vow=1),.22)
    for i,(t,n) in enumerate(((4,74),(7,77),(10.5,76),(22,74),(25,72),(29,69),(40,74),(43,81),(47,79),(58,77),(61,76),(65,73))): y=modal(4.5,mf(n),[1,2.0,3.01,4.2],[1.6,.9,.5,.3],[1,.35,.18,.08],.001); tr.a(t,np.stack([y*.8,y],1)*.10,1.)
    tr.out("music_ambient",5.,.5,.6)
def m_title():
    tr=Track(64.); c=[(38,50,57,62,65),(41,53,57,60,65),(34,46,58,62,65),(33,45,57,61,64)]*2; mel=[(0,69,3),(3,74,3),(6,76,2),(8,77,5),(13,76,1),(14,74,2),(16,74,4),(20,70,3),(23,72,1),(24,73,6),(32,74,3),(35,77,3),(38,79,2),(40,81,5),(45,79,1),(46,77,2),(48,77,3),(51,76,1),(52,74,4),(56,73,6)]
    for i,ns in enumerate(c):
        for k,n in enumerate(ns): tr.a(i*8+k*.1,strings(n,7.6,1.4,2.2,seed=i*9+k,bright=1400),.6)
        for n in ns[2:]: tr.a(i*8,choir(n,7.4,1.6,2.2,seed=i,vow=1),.28 if i<4 else .45)
        tr.a(i*8,drum(44,2.5,.9,.2),.55)
    for t,n,d in mel: tr.a(t,strings(n,d*.96,.35,.7,seed=t),.85 if t<32 else 1.); tr.a(t,choir(n,d*.96,.4,.9,seed=t),.35 if t<32 else .7)
    tr.out("music_title",4.5,.45,.7)
if __name__=="__main__": {"sfx":sfx,"boss":m_boss,"amb":m_amb,"title":m_title}[sys.argv[1]]()
