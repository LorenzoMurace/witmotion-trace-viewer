"""Regenerates tests/fixtures/sim-jumpsquat.txt (a simulated recording in the WitMotion .txt format).
Run from the repo root:  python3 tests/fixtures/generators/gen_jumpsquat.py
Prints the true values the regression suite checks against.

Three jump squats with the bar held tight on the shoulders, so bar and athlete move together and
the bar is in free fall during the flight. Each rep: countermovement from standing, push to
take-off, flight, landing impact (~30 ms), absorb, stand up slowly, pause 1.5 s.
The bar's vertical acceleration is built as smooth functions (a degree-7 polynomial in position for
the countermovement + push, two quintics for the absorb and the stand, a half-sine impact pulse at landing) and the
sensor reading is the specific force (a + g) seen through a tilted, slightly rocking sensor."""
import os
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","sim-jumpsquat.txt")
import numpy as np, datetime as dt, json
G=9.80665; F=2000; fs=200; dtF=1.0/F
H_TO=0.05                      # bar height at take-off above standing (on the toes, legs straight)

def poly(conds):
    """Position polynomial p(t)=sum c_i t^i from n conditions (t, derivative order, value)."""
    n=len(conds); A=np.zeros((n,n)); b=np.zeros(n)
    for r,(t,d,val) in enumerate(conds):
        for i in range(d,n):
            A[r,i]=np.prod(range(i-d+1,i+1))*t**(i-d)
        b[r]=val
    return np.linalg.solve(A,b)
def peval(c,t,d=0):
    out=np.zeros_like(t)
    for i in range(d,len(c)): out+=c[i]*np.prod(range(i-d+1,i+1))*t**(i-d)
    return out

acc=[]                         # bar acceleration (m/s^2), 2000 Hz
truth=[]
def still(sec): acc.extend([0.0]*int(round(sec*F)))
def rep(vto,D,tb,Tp,absorb=0.18,tb2=0.5,Tst=1.0):
    t0=len(acc)*dtF
    # countermovement + push: standing at rest -> bottom at -D (v=0) -> take-off at H_TO with vto, a=-g
    T=tb+Tp
    c=poly([(0,0,0),(0,1,0),(0,2,0),(tb,0,-D),(tb,1,0),(T,0,H_TO),(T,1,vto),(T,2,-G)])
    tt=np.arange(int(round(T*F)))*dtF
    a=peval(c,tt,2); v=peval(c,tt,1)
    assert a.min()>=-G-1e-6, 'pull on the bar during contact'
    assert (v[1:int(tb*F)]<0).all() and (v[int(tb*F)+1:]>0).all(), 'countermovement shape'
    acc.extend(a); tto=t0+T; amin=1+a[:int(tb*F)].min()/G
    # flight: free fall, landing at the take-off height
    tf=2*vto/G; acc.extend([-G]*int(round(tf*F)))
    # landing impact over tau: baseline -g -> +g (smoothstep), plus a half-sine pulse that removes dv
    tau=0.03; v1=0.4*vto; dv=vto-v1; a1=0.3*G; ab=0.2*G
    ti=np.arange(int(round(tau*F)))*dtF; x=ti/tau; ss=x*x*(3-2*x)
    K=dv+G*tau-(G+a1)*tau/2
    ai=-G+(G+a1)*ss+K*np.pi/(2*tau)*np.sin(np.pi*x)
    acc.extend(ai)
    # displacement and speed after the impact (integrate what was built)
    vv=np.cumsum(acc)*dtF; pp=np.cumsum(vv)*dtF
    pL=pp[-1]; vL=vv[-1]
    # absorb down to -absorb (below standing), then stand up slowly to 0 and stop (two quintics)
    c2=poly([(0,0,pL),(0,1,vL),(0,2,a1),(tb2,0,-absorb),(tb2,1,0),(tb2,2,ab)])
    c3=poly([(0,0,-absorb),(0,1,0),(0,2,ab),(Tst,0,0),(Tst,1,0),(Tst,2,0)])
    t2=np.arange(int(round(tb2*F)))*dtF; t3=np.arange(int(round(Tst*F)))*dtF
    a2=np.r_[peval(c2,t2,2),peval(c3,t3,2)]; v2=peval(c2,t2,1); v3=peval(c3,t3,1)
    assert a2.min()>=-G-1e-6, 'absorb pulls'
    assert (v2[:-1]<0).all() and (v3[1:-1]>-1e-3).all(), 'absorb shape'
    acc.extend(a2)
    truth.append(dict(start=t0,takeoff=tto,land=tto+tf,vto=vto,flight=tf,h_flight=G*tf*tf/8,h_vel=vto*vto/(2*G),
                      depth=D,descent=tb,min_unweight_g=amin,push=Tp,peak_push=float(v.max()),stand_peak=float(v3.max())))
still(2.0)
# (take-off velocity, depth, descent time, push mean velocity / take-off velocity); the descent
# times keep the unweighting realistic (lowest sensor reading 0.5-0.6 g)
for i,(vto,D,tb,k) in enumerate([(1.2,0.35,0.8,0.70),(1.5,0.40,0.9,0.62),(1.8,0.45,0.9,0.62)]):
    rep(vto,D,tb=tb,Tp=(D+H_TO)/(k*vto))
    still(1.5 if i<2 else 2.0)
a=np.array(acc); v=np.cumsum(a)*dtF; p=np.cumsum(v)*dtF
print('end velocity %.4f m/s, end height %.4f m' % (v[-1],p[-1]))
# sensor: tilted, rocking a few degrees about its own x axis as the bar goes down and up
def R(axis,ang):
    c,s=np.cos(ang),np.sin(ang)
    return {'x':np.array([[1,0,0],[0,c,-s],[0,s,c]]),'y':np.array([[c,0,s],[0,1,0],[-s,0,c]]),'z':np.array([[c,-s,0],[s,c,0],[0,0,1]])}[axis]
R0=R('z',np.radians(30))@R('y',np.radians(25))@R('x',np.radians(-15))
w=-np.radians(6)*p/0.4; wd=np.gradient(w)*F
rng=np.random.default_rng(11)
s=slice(0,len(a),F//fs)
fz=(a[s]+G)/G; ws=w[s]; N=len(fz)
accS=np.zeros((N,3))
for k in range(N):
    Rk=R0@R('x',ws[k])
    accS[k]=Rk.T@np.array([0,0,fz[k]])
accS+=rng.normal(0,0.004,(N,3))
gyr=np.c_[np.rad2deg(wd[s]),np.zeros(N),np.zeros(N)]+rng.normal(0,0.15,(N,3))+np.array([0.2,-0.15,0.1])
accS=np.clip(np.round(accS*2048)/2048,-16,16)
t0=dt.datetime(2026,11,18,18,0,0)
with open(OUT,'w') as fo:
    fo.write('time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\r\n')
    for k in range(N):
        ts=(t0+dt.timedelta(seconds=(k//10)*0.05)).isoformat(timespec='milliseconds')
        fo.write(ts+'\tWT901BLE67\t'+'\t'.join('%.4f'%x for x in accS[k])+'\t'+'\t'.join('%.3f'%x for x in gyr[k])+'\t0.000\t0.000\t0.000\r\n')
print('peak |acc| %.2f g, samples %d, %.2f s' % (np.abs(fz).max(),N,N/fs))
print(json.dumps([{k:round(float(x),4) for k,x in r.items()} for r in truth],indent=1))
