"""Turns measured SOFA head responses into compact, evenly gridded ear profiles.

Each response becomes a minimum-phase filter plus a separate arrival time, which is what
lets the app interpolate smoothly between directions and rescale the listener's head size.
usage: python3 build_hrtf.py in.sofa out.bin [--per-ear]
"""
import sys, h5py, numpy as np
from scipy.signal import resample_poly, butter, sosfiltfilt
from fractions import Fraction
FS, N, TAPS = 48000, 1024, 160
src, out, per_ear = sys.argv[1], sys.argv[2], '--per-ear' in sys.argv
h = h5py.File(src, 'r')
ir = h['Data.IR'][...].astype(float); pos = h['SourcePosition'][...]; fs = int(np.ravel(h['Data.SamplingRate'][...])[0])
if fs != FS:
    f = Fraction(FS, fs); ir = resample_poly(ir, f.numerator, f.denominator, axis=-1)
ir = ir[..., :N]; ir = np.pad(ir, ((0,0),(0,0),(0,N-ir.shape[-1])))
def vec(az, el):
    a, e = np.radians(az), np.radians(el)
    return np.stack([np.cos(e)*np.cos(a), np.cos(e)*np.sin(a), np.sin(e)], -1)   # x front, y left, z up
V = vec(pos[:,0], pos[:,1])
mag = np.abs(np.fft.rfft(ir, axis=-1)) + 1e-7
def minphase(m):
    c = np.fft.irfft(np.log(m), axis=-1); c[..., 1:N//2] *= 2; c[..., N//2+1:] = 0
    return np.fft.irfft(np.exp(np.fft.rfft(c, axis=-1)), axis=-1)
# arrival time: best lag between the raw response and its minimum-phase twin, below 3 kHz
sos = butter(2, [300, 3000], 'band', fs=FS, output='sos'); mp = minphase(mag); UP = 16
A = np.fft.rfft(sosfiltfilt(sos, np.pad(ir, ((0,0),(0,0),(N//2,N//2))), axis=-1))
B = np.fft.rfft(sosfiltfilt(sos, np.pad(mp, ((0,0),(0,0),(N//2,N//2))), axis=-1))
cc = np.fft.irfft(A*np.conj(B), n=2*N*UP, axis=-1); lag = cc.argmax(-1).astype(float); lag[lag > N*UP] -= 2*N*UP
delay = lag/UP
# equal-area weights, then diffuse-field equalisation so that the profile adds direction, not tint
probe = np.random.default_rng(1).normal(size=(60000,3)); probe /= np.linalg.norm(probe,axis=1,keepdims=True)
ok = probe[:,2] > np.sin(np.radians(pos[:,1].min()-5)); near = np.argmax(probe[ok]@V.T,1)
w = np.bincount(near, minlength=len(V)).astype(float); w /= w.sum()
df = np.sqrt((w[:,None,None]*mag**2).sum(0))
if not per_ear: df[:] = np.sqrt((df**2).mean(0))
fr = np.fft.rfftfreq(N, 1/FS)
def smooth(m, frac):
    o = np.empty_like(m)
    for k,f in enumerate(fr):
        r = max(1.0, k*(2**(frac/2)-1)); a,b = int(max(0,k-r)), int(min(len(fr)-1,k+r)); o[...,k] = np.sqrt((m[...,a:b+1]**2).mean(-1))
    return o
mag = mag / smooth(df, 1/3)
lo = np.clip((np.log2(np.maximum(fr,1)/120)/1.0), 0, 1)                     # measurements are unreliable below ~200 Hz
mag = np.exp(np.log(np.clip(mag,1e-4,None))*lo)
hi = np.clip((fr-17500)/3500, 0, 1); ref = mag[..., (fr>15000)&(fr<17500)].mean(-1, keepdims=True)
mag = mag*(1-hi)+ref*hi
mag = np.clip(smooth(mag, 1/12), 10**(-45/20), 10**(18/20))
delay -= (w[:,None]*delay).sum(0).mean()
AZ, EL = np.arange(0,360,5), np.arange(-90,91,5)
g = np.stack(np.meshgrid(EL, AZ, indexing='ij'), -1).reshape(-1,2)
G = vec(g[:,1], np.maximum(g[:,0], pos[:,1].min()))
d = G@V.T; idx = np.argsort(-d,1)[:,:4]; ang = np.arccos(np.clip(np.take_along_axis(d,idx,1),-1,1))
W = 1/(ang+np.radians(.15))**2; W /= W.sum(1,keepdims=True)
L = np.einsum('gk,gkef->gef', W, np.log(mag[idx])); D = np.einsum('gk,gke->ge', W, delay[idx])
low = g[:,0] < pos[:,1].min()                                                  # unmeasured cone under the listener: shrink the time gap
D[low] *= (np.cos(np.radians(g[low,0]))/np.cos(np.radians(pos[:,1].min())))[:,None]
F = minphase(np.exp(L))[..., :TAPS]; fade = np.ones(TAPS); fade[-32:] = np.cos(np.linspace(0,np.pi/2,32))**2; F *= fade
if per_ear:                                                                    # real people are lopsided: centre the front image
    e = np.sqrt((F[(EL==0).argmax()*len(AZ)]**2).sum(-1)); F *= (np.sqrt(e.prod())/e)[None,:,None]; D -= (D[(EL==0).argmax()*len(AZ)]-D[(EL==0).argmax()*len(AZ)].mean())[None,:]
F = F.astype('<f4'); D = D.astype('<f4')
with open(out,'wb') as f:
    np.array([len(EL),len(AZ),TAPS,FS],'<i4').tofile(f); D.tofile(f); F.tofile(f)
def q(az,el): return (np.where(EL==el)[0][0])*len(AZ)+az//5
for az in (0,30,90,180,270): i=q(az,0); print(az,'delay us',np.round(D[i]/FS*1e6),'dB',np.round(10*np.log10((F[i]**2).sum(-1)),1))
