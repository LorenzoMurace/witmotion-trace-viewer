"""Regenerates tests/fixtures/sim-snatch.txt (a simulated recording in the WitMotion .txt format).
Run from the repo root:  python3 tests/fixtures/generators/gen_snatch.py
Prints the true values the regression suite checks against."""
import os
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","sim-snatch.txt")
import numpy as np, datetime as dt, json
G=9.80665; F=2000; fs=200
def build(segs):
    v=[0.0]
    for d,ve in segs:
        n=int(round(d*F)); v0=v[-1]
        x=(1-np.cos(np.pi*np.arange(1,n+1)/n))/2
        v.extend(v0+(ve-v0)*x)
    return np.array(v)
one=[(2.0,0),(0.6,1.45),(0.25,2.05),(0.27,-0.8),(0.10,0.0),(0.25,-0.6),(0.3,0),(0.4,0),(0.5,0.85),(0.6,0),(1.5,0),
     (0.4,-0.9),(0.5,0),(0.6,0),(0.6,-1.4),(0.686,0)]
v=build(one+[(3.0,0)]+one[1:]+[(2.0,0)])
p=np.cumsum(v)/F
# make each lowering end exactly at the floor: fine as is; report truth
a=np.gradient(v)*F
t=np.arange(len(v))/F
# rotation about bar axis: follows a smooth function of height change during turnover
th=np.zeros(len(v)); 
om=np.zeros(len(v))
# rotate +120 deg when bar decelerates after pull (v from 2.05 to -0.8) and back when lowering to floor
idx=np.where((a<-6))[0]
om[idx]=1.0
# normalise each burst to 120 deg; rotate back slowly during last descent
bursts=np.split(idx,np.where(np.diff(idx)>1)[0]+1)
om[:]=0
for b in bursts:
    n=len(b); om[b]=np.deg2rad(120)*np.sin(np.pi*np.arange(n)/n)**2/(n/F/2)
    e=b[-1]+int(4.0*F); n2=int(1.5*F); om[e:e+n2]-=np.deg2rad(120)*np.sin(np.pi*np.arange(n2)/n2)**2/(n2/F/2)
th=np.deg2rad(20)+np.cumsum(om)/F
rng=np.random.default_rng(3)
s=slice(0,len(v),F//fs)
f=(a[s]+G)/G; thx=th[s]; N=len(f)
ax=-np.sin(thx)*f; az=np.cos(thx)*f; ay=np.zeros(N)   # sensor rotated about its y axis
acc=np.c_[ax,ay,az]+rng.normal(0,0.004,(N,3))
gyr=np.c_[np.zeros(N),np.rad2deg(om[s]),np.zeros(N)]+rng.normal(0,0.15,(N,3))+np.array([0.2,-0.15,0.1])
acc=np.clip(np.round(acc*2048)/2048,-16,16)
t0=dt.datetime(2026,11,17,19,0,0)
with open(OUT,'w') as fo:
    fo.write('time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\r\n')
    for k in range(N):
        ts=(t0+dt.timedelta(seconds=(k//10)*0.05)).isoformat(timespec='milliseconds')
        fo.write(ts+'\tWT901BLE67\t'+'\t'.join('%.4f'%x for x in acc[k])+'\t'+'\t'.join('%.3f'%x for x in gyr[k])+'\t0.000\t0.000\t0.000\r\n')
# truth for lift 1
ts_=t[s]; vs=v[s]; ps=p[s]
def truth(i0,i1):
    seg=slice(i0,i1); ipk=i0+np.argmax(vs[seg]); 
    itop=ipk+np.argmax(vs[ipk:i1]<=0); 
    ib=itop+np.argmin(ps[itop:itop+int(2*fs)])
    ifin=ib+np.argmax(ps[ib:ib+int(3*fs)])
    base=ps[i0]
    return dict(peak=vs[ipk],height=ps[itop]-base,drop=ps[itop]-ps[ib],catch=ps[ib]-base,finish=ps[ifin]-base,start=ts_[i0])
half=len(vs)//2
print(json.dumps([{k:round(float(x),3) for k,x in truth(a_,b_).items()} for a_,b_ in [(int(1.5*fs),half-200),(half,len(vs)-100)]]))
print('final p',ps[half-10],ps[-1])
