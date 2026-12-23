# SPDX-License-Identifier: PolyForm-Strict-1.0.0
import numpy as np, os, subprocess, wave
S=os.environ['WORK']; A=os.environ['REPO']+'/public/audio'
R=48000; N=30*R
sfx=np.zeros(N)
def add(buf,t,sig,g=1.0):
    i=int(t*R)
    if i<N: n=min(len(sig),N-i); buf[i:i+n]+=sig[:n]*g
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
fx('impacts/metal_clank.mp3',1.7,.3); fx('impacts/metal_hit_1.mp3',2.3,.25); fx('engines/sport_rev.mp3',3,.35,2.0)
# drift 5-8 s, night 8-10 s
fx('engines/sport_rev.mp3',5,.5,3.0); fx('tires/skid_loop.mp3',5,.55,2.2)
fx('weather/rain_heavy_loop.mp3',8,.35,2.0); fx('engines/petrol_high.mp3',8,.3,2.0)
# excavator 10-14 s: diesel, digging, swing, dumping
fx('engines/diesel_idle.mp3',10,.55,4.0)
for t,f,g in [(10.2,'footsteps/gravel_1.mp3',.6),(10.6,'impacts/metal_clank.mp3',.25),(10.9,'footsteps/gravel_1.mp3',.55),(12.95,'footsteps/sand_1.mp3',.8),(13.2,'footsteps/gravel_1.mp3',.6),(13.5,'footsteps/sand_1.mp3',.6)]: fx(f,t,g)
# crane 14-17.5 s: outriggers, hoist, swing
fx('engines/heavy_idle.mp3',14,.55,3.5)
for t,f,g in [(14.1,'impacts/metal_clank.mp3',.45),(15.0,'impacts/metal_hit_1.mp3',.4),(15.2,'ui/click_1.mp3',.5),(16.0,'impacts/metal_clank.mp3',.3)]: fx(f,t,g)
# plow 17.5-20 s
fx('engines/diesel_idle.mp3',17.5,.55,2.5); fx('weather/wind_loop.mp3',17.5,.35,2.5)
for k in range(5): fx(f'footsteps/snow_{1+k%2}.mp3',17.6+k*.45,.5)
# on foot 20-22 s, self inspection 22-24 s
for k in range(5): fx(f'footsteps/asphalt_{1+k%3}.mp3',20.1+k*.36,.55)
fx('ui/cloth_pickup.mp3',22,.6); fx('ui/click_1.mp3',22.5,.5); fx('human/heartbeat.mp3',22.6,.7,1.4)
for t,f,g in [(24,'impacts/crash_heavy.mp3',.8),(24.5,'tires/skid_loop.mp3',.45),(25,'vehicles/horn_truck.mp3',.45),(25.5,'impacts/crash_metal.mp3',.8)]:
    add(sfx,t,load(f)[:int(.5*R)],g)
fx('impacts/metal_hit_2.mp3',26,.5); fx('engines/v8_idle.mp3',26.3,.2,3.4)

def write(name,x):
    x=x/max(1,np.abs(x).max()/.95); x[-R//2:]*=np.linspace(1,0,R//2)
    w=wave.open(name,'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(R); w.writeframes((x*32767).astype('<i2').tobytes()); w.close()
write(f'{S}/mix.wav', sfx*.85)
