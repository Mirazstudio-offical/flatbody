# SPDX-License-Identifier: PolyForm-Strict-1.0.0
import numpy as np, os, subprocess, wave
S=os.environ['WORK']; A=os.environ['REPO']+'/public/audio'
R=48000; N=30*R; rng=np.random.default_rng(1)
music=np.zeros(N); sfx=np.zeros(N)
def add(buf,t,sig,g=1.0):
    i=int(t*R); 
    if i<N: n=min(len(sig),N-i); buf[i:i+n]+=sig[:n]*g
def tt(d): return np.arange(int(d*R))/R
def hz(m): return 440*2**((m-69)/12)
def kick():
    t=tt(.32); f=48+110*np.exp(-t*32); return np.sin(2*np.pi*np.cumsum(f)/R)*np.exp(-t*11)
def noise(d,decay,hp):
    t=tt(d); n=rng.standard_normal(len(t))
    for _ in range(hp): n=np.diff(n,prepend=0)
    return n*np.exp(-t*decay)/(2**hp)
def saw(f,d,harm=8):
    t=tt(d); return sum(np.sin(2*np.pi*f*k*t)/k for k in range(1,harm+1))
def env(d,a=.005,r=.05):
    t=tt(d); return np.minimum(1,t/a)*np.minimum(1,(d-t)/r)
chords=[(38,[62,65,69]),(34,[62,65,70]),(36,[60,64,67]),(33,[60,64,69])]
# intro riser 0.5-3 s, drop on the title at 3 s, one chord per 2 s bar
t=tt(2.5); add(music,.5,noise(2.5,0,1)*(t/2.5)**2,.10); add(music,0,saw(hz(38),3,4)*env(3,1,.2),.10)
for bar in range(12):
    t0=3+bar*2
    if t0>=26: break
    root,ch=chords[bar%4]
    for m in ch: add(music,t0,(saw(hz(m),2,5)+saw(hz(m)*1.006,2,5))*env(2,.02,.3),.028)
    for e in range(8):
        add(music,t0+e*.25,saw(hz(root+(12 if e%4==3 else 0)),.23,6)*env(.23,.004,.06),.17)
    for b in range(4):
        add(music,t0+b*.5,kick(),.75)
        if b%2 and t0+b*.5>=5: add(music,t0+b*.5,noise(.18,22,1),.20)
    step=.125 if t0>=21 else .25
    if t0>=5:
        for h in range(int(2/step)): add(music,t0+h*step,noise(.05,90,2),.10 if h%2 else .06)
    if t0>=11:
        for k,m in enumerate([ch[0],ch[2],ch[1],ch[2]]*4): add(music,t0+k*.125,np.sin(2*np.pi*hz(m+12)*tt(.11))*env(.11,.003,.08),.05)
for c in (5,11,17,22,26): add(music,c-.35,noise(.35,0,1)*tt(.35)/.35,.12); add(music,c,noise(1.2,4,1),.16)
for m in [38,50,62,65,69]: add(music,26,saw(hz(m),4,5)*env(4,.01,2.2),.07)
add(music,26,kick(),.9)

def load(f,dur=None):
    raw=subprocess.run(['ffmpeg','-v','error','-i',f'{A}/{f}','-f','f32le','-ac','1','-ar',str(R),'-'],capture_output=True,check=True).stdout
    x=np.frombuffer(raw,np.float32).astype(float)
    if dur:
        n=int(dur*R); x=np.tile(x,n//len(x)+1)[:n]
    x=x/(np.abs(x).max()+1e-9)
    f=min(int(.04*R),len(x)//2); x[:f]*=np.linspace(0,1,f); x[-f:]*=np.linspace(1,0,f)
    return x
def fx(f,t,g,dur=None): add(sfx,t,load(f,dur),g)
# opening crash: contact is video frame 15
fx('engines/sport_rev.mp3',0,.5,.5); fx('impacts/crash_heavy.mp3',.5,1.0); fx('impacts/glass_break.mp3',.55,.7); fx('impacts/crash_metal.mp3',.8,.45)
fx('impacts/metal_clank.mp3',1.7,.3); fx('impacts/metal_hit_1.mp3',2.3,.25)
fx('engines/sport_rev.mp3',5,.45,2.4); fx('tires/skid_loop.mp3',5,.5,1.8)
fx('weather/rain_heavy_loop.mp3',7.5,.3,2.0); fx('engines/petrol_high.mp3',7.5,.3,2.0)
fx('engines/heavy_idle.mp3',9.5,.5,3.5); fx('vehicles/horn_truck.mp3',11,.45)
fx('engines/diesel_idle.mp3',13,.5,4.0); fx('weather/wind_loop.mp3',15,.3,2.0)
fx('vehicles/door_open.mp3',17,.6); fx('vehicles/door_close.mp3',17.4,.5)
for k in range(5): fx(f'footsteps/asphalt_{1+k%3}.mp3',17.6+k*.3,.5)
fx('ui/cloth_pickup.mp3',19,.6); fx('ui/click_1.mp3',19.7,.5); fx('human/heartbeat.mp3',20.5,.7,1.5)
for t,f,g in [(22,'impacts/crash_heavy.mp3',.8),(22.5,'tires/skid_loop.mp3',.4),(23,'impacts/glass_break.mp3',.6),(23.5,'vehicles/horn_car.mp3',.4),(24,'impacts/crash_metal.mp3',.7),(24.5,'vehicles/horn_truck.mp3',.4),(25,'tires/skid_loop.mp3',.45),(25.5,'impacts/crash_heavy.mp3',.8)]:
    add(sfx,t,load(f)[:int(.5*R)],g)
fx('impacts/metal_hit_2.mp3',26,.5); fx('engines/v8_idle.mp3',26.3,.2,3.4)

def write(name,x):
    x=x/max(1,np.abs(x).max()/.95); x[-R//2:]*=np.linspace(1,0,R//2)
    w=wave.open(name,'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(R); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
write(f'{S}/mix_music.wav', music*.8+sfx*.65); write(f'{S}/mix_sfx.wav', sfx*.85)
