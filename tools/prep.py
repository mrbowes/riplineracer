# Turns downloaded Freesound previews (raw/<id>.ogg) into the game's loops and one-shots.
import subprocess, numpy as np, json, os, wave
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets', 'audio')
os.makedirs(OUT, exist_ok=True)
def load(i, sr, ss=0, t=None):
    cmd=['ffmpeg','-loglevel','error','-ss',str(ss),'-i',f'raw/{i}.ogg']+(['-t',str(t)] if t else [])+['-ac','1','-ar',str(sr),'-f','f32le','-']
    return np.frombuffer(subprocess.run(cmd,capture_output=True,check=True).stdout,dtype=np.float32).copy()
def write_wav(path, x, sr):
    x=np.clip(x,-1,1); d=(x*32767).astype('<i2')
    with wave.open(path,'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(d.tobytes())
def loop(name, i, ss, L, sr=32000, fade=0.25, peak=0.85):
    x=load(i, sr, ss, L+fade+0.05)
    n=int(L*sr); f=min(int(fade*sr), len(x)-n)
    assert f > sr*0.05, (name, f)
    out=x[:n].copy(); r=np.linspace(0,1,f)
    out[:f]=x[:f]*np.sqrt(r)+x[n:n+f]*np.sqrt(1-r)
    out*=peak/np.max(np.abs(out))
    write_wav(f'{OUT}/{name}.wav', out, sr); return out
def shot(name, i, ss=0, t=None, trim=True, fadeout=0.08, peak=0.95, rev=False):
    sr=44100
    x=load(i, sr, ss, t)
    if trim:
        th=np.max(np.abs(x))*0.03; k=np.argmax(np.abs(x)>th); x=x[max(0,k-int(0.004*sr)):]
    # trim quiet tail
    env=np.abs(x); th=np.max(env)*0.004; idx=np.where(env>th)[0]; x=x[:idx[-1]+1] if len(idx) else x
    f=min(len(x)//3,int(fadeout*sr)); x[-f:]*=np.linspace(1,0,f)
    x*=peak/np.max(np.abs(x))
    tmp=f'/tmp/{name}.wav'; write_wav(tmp,x,sr)
    subprocess.run(['ffmpeg','-loglevel','error','-y','-i',tmp,'-codec:a','libmp3lame','-b:a','112k',f'{OUT}/{name}.mp3'],check=True)
    return len(x)/sr
used={}
def U(i, role): used.setdefault(str(i), []).append(role)
# engine + loops
for name,i,ss,L in [('engine_idle',432304,1.0,2.0),('engine_drive',450032,2.0,2.4),('engine_high',348856,0.05,2.6),
                    ('loop_boost',146770,0.5,2.6),('loop_wind',135034,0.5,4.0),('loop_scrape',385939,0.8,2.4),('loop_tether',222679,0.02,0.8)]:
    loop(name,i,ss,L); U(i,name)
shots=[('wreck',675902,0,None),('wreck_2',675259,0,None),('wreck_3',675466,0,3.0),
 ('hit',614062,0,1.4),('hit_2',381591,0,None),
 ('smash',703248,0,2.6),('smash_2',703247,0,2.8),
 ('crack',321478,0,None),('crack_2',194688,0,None),
 ('rip_fire',541975,0,None),('rip_fire_2',792318,0.7,0.65),
 ('rip_attach',366248,0,0.6),('rip_attach_2',337868,0,0.7),
 ('whip',507466,0,None),('whip_2',707500,0,None),
 ('jump',707501,0,None),('land',422754,0,None),('land_2',536766,0,None),
 ('pickup',523649,0,None),('pickup_2',523655,0,None),('lap',523654,0,None),
 ('boost',404333,0,None),('skid',774265,0,None),('boom',732089,0,None)]
for name,i,ss,t in shots:
    d=shot(name,i,ss,t); U(i,name); print(f'{name:14} {d:5.2f}s')
json.dump(used, open('used.json','w'), indent=1)
