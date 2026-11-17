"""Regenerates tests/fixtures/sim-legpress-pad.txt (a simulated recording in the WitMotion .txt format).
Run from the repo root:  python3 tests/fixtures/generators/gen_legpress.py
Prints the true values the regression suite checks against."""
import os
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","sim-legpress-pad.txt")
import numpy as np, datetime as dt, json
G=9.80665; fs=200; F=2000; m=150.0; th=np.radians(45); gs=G*np.sin(th)
rng=np.random.default_rng(5)
segs=[]; truth=[]
x=0.0; v=0.0; tlist=[]; alist=[]
def run(dur,force_fn):
    global x,v
    n=int(dur*F)
    for i in range(n):
        f=force_fn(i/F)
        onstops = x<=0 and v<=0
        if onstops:
            a = max(0.0,(f/m)-gs)            # stops hold the sled until the push exceeds the weight component
            if a==0: v=0; x=0
        else:
            a=f/m-gs
        v+=a/F; x+=v/F
        if x<0:   # impact on the stops: stop within one step (simulated as large decel spread below)
            alist.append(a); x=0; v_imp=v; v=0; tlist.append(len(alist)); continue
        alist.append(a)
run(1.5,lambda t:0)
for Fpk,T in [(3200,0.30),(3600,0.25),(4000,0.22)]:
    t0=len(alist)/F
    run(T,lambda t,Fpk=Fpk,T=T: Fpk*np.sin(np.pi*t/T)**1.5)
    run(1.8,lambda t:0)
    truth.append(dict(start=t0,Fpk=Fpk,T=T))
a=np.array(alist)
# impacts: replace the single-sample stop by a short half-sine deceleration pulse (15 ms)
vel=np.cumsum(a)/F
for idx in tlist:
    pass
# recompute impacts properly: find sample where x hit 0 with negative velocity -> add pulse
a2=a.copy(); v=0; x=0; 
out=[]
v=0;x=0
for i in range(len(a)):
    v+=a[i]/F; x+=v/F
# simpler: build acceleration of the sled from the simulated position via finite differences, with impacts spread
pos=np.zeros(len(a)); v=0; x=0
for i in range(len(a)):
    v+=a[i]/F; x+=v/F
    if x<0: x=0; v=0
    pos[i]=x
from scipy.ndimage import gaussian_filter1d
pos=gaussian_filter1d(pos,6)                   # ~3 ms smoothing makes the impact a short pulse
acc=np.gradient(np.gradient(pos))*F*F
# true per push. Release is where the foot stops pushing (applied force back to zero, at start + T),
# not where the sled is fastest: between the two the foot still pushes, with less than the weight.
vgr=np.gradient(pos)*F
for tr in truth:
    i0=int(tr['start']*F); ie=int((tr['start']+tr['T'])*F)
    mov=np.where(pos[i0:i0+int(1.5*F)]>1e-5)[0]
    tr['t_move']=tr['start']+mov[0]/F; tr['t_release']=tr['start']+tr['T']
    tr['push']=tr['t_release']-tr['t_move']; tr['v_release']=float(vgr[ie]); tr['x_push']=float(pos[ie])
    ret=ie+np.argmax(pos[ie:]<=1e-5); tr['air']=(ret-ie)/F
# sensor frame: rail direction u, gravity g in sensor axes (sensor tilted arbitrarily on the pad)
u=np.array([0.2,0.9,0.39]); u/=np.linalg.norm(u)
up=np.array([0.0,0.6,0.8]); up=up-np.dot(up,u)*u; up/=np.linalg.norm(up); up=np.sin(th)*u+np.cos(th)*up  # makes 45 deg between rail and horizontal
sub=slice(0,len(acc),F//fs); A=acc[sub]
meas=(np.outer(A,u)/G)+up+rng.normal(0,0.004,(len(A),3))
gyr=rng.normal(0,0.15,(len(A),3))+[0.1,-0.2,0.05]
t0=dt.datetime(2026,11,17,20,0,0)
with open(OUT,'w') as fo:
    fo.write('time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\r\n')
    for k in range(len(A)):
        ts=(t0+dt.timedelta(seconds=(k//10)*0.05)).isoformat(timespec='milliseconds')
        fo.write(ts+'\tWT901BLE67\t'+'\t'.join('%.4f'%x for x in meas[k])+'\t'+'\t'.join('%.3f'%x for x in gyr[k])+'\t0\t0\t0\r\n')
print('mass 150 kg, rail incline', round(float(np.degrees(np.arcsin(np.dot(u,up)))),1), 'deg')
for tr in truth: print({k:round(float(v),3) for k,v in tr.items()})
