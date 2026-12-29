"""HURDAT2 -> src/data/storms.json. Usage: python -I data_storms.py hurdat.rds mask.json out.json
Keeps every storm since 1900 that reached 64 kt and passed within 700 n mi of the US coast at 50 kt or more."""
import sys, json, base64, warnings, numpy as np, pandas as pd, rdata
from scipy.spatial import cKDTree
warnings.filterwarnings('ignore')
d = rdata.read_rds(sys.argv[1])
for c in ('id','name','record_id','sys_status'): d[c] = d[c].fillna('').astype(str)
d['lon'] = [g[0] for g in d.geom]; d['lat'] = [g[1] for g in d.geom]; d['year'] = d.id.str[4:8].astype(int)
m = json.load(open(sys.argv[2])); us = np.unpackbits(np.frombuffer(base64.b64decode(m['us']), np.uint8), bitorder='little')[:m['nx']*m['ny']].reshape(m['ny'], m['nx'])
edge = us & ~(np.roll(us,1,0)&np.roll(us,-1,0)&np.roll(us,1,1)&np.roll(us,-1,1))
jj, ii = np.nonzero(edge); la = m['lat0']+(jj+.5)*.1; lo = m['lon0']+(ii+.5)*.1
k = lambda lat, lon: np.c_[np.asarray(lat)*60, np.asarray(lon)*60*np.cos(np.radians(33))]
# coast = land cells next to salt water: drop the northern border and the lakes
keep = ~((la > 41.6) & (lo < -72.5)) & ~((la > 45.2)) & ~((lo < -97.6) & (la > 26.5))& ~((lo < -99))
t = cKDTree(k(la[keep], lo[keep]))
d['dist'] = t.query(k(d.lat, d.lon))[0]
def radius(kt):
    q = d[[f'wind_{kt}kt_{s}' for s in ('ne','se','sw','nw')]].to_numpy(); n = (q > 0).sum(1)
    return np.where((d.year >= 2004) & (n > 0), np.nansum(q, 1)/4, np.nan), n
for kt in (34, 50, 64): d[f'r{kt}'], d[f'n{kt}'] = radius(kt)
out = []
usm = lambda la, lo: bool(0 <= int((lo-m['lon0'])/.1) < m['nx'] and 0 <= int((la-m['lat0'])/.1) < m['ny'] and us[int((la-m['lat0'])/.1), int((lo-m['lon0'])/.1)])
def reference(s):
    '''Hour of the strongest US landfall, else of the closest approach at 50 kt or more.'''
    t = (s.datetime - s.datetime.iloc[0]).to_numpy()/3600; h = np.arange(0, t[-1]+.01, .5)
    la, lo, v, di = (np.interp(h, t, s[c]) for c in ('lat','lon','wind_max_sus','dist')); on = [usm(a, b) for a, b in zip(la, lo)]
    hits = [i for i in range(1, len(h)) if on[i] and not on[i-1] and v[i] >= 30]
    if hits: i = max(hits, key=lambda i: v[i]); return h[i], 1, v[i]
    w = np.where(v >= 50, di, 1e9); i = int(np.argmin(w)); return h[i], 0, di[i]
for sid, s in d.groupby('id', sort=False):
    y = s.year.iloc[0]
    if y < 1900 or s.wind_max_sus.max() < 64: continue
    near = s[(s.dist < 700) & (s.wind_max_sus >= 50)]
    if not len(near): continue
    s = s.reset_index(drop=True)
    idx = s.index[(s.dist < 900) & (s.wind_max_sus > 0)]
    s = s.loc[idx.min():idx.max()]; s = s[s.wind_max_sus > 0]
    t0 = s.datetime.iloc[0]; f = lambda x: 0 if not np.isfinite(x) else int(round(x))
    r = reference(s)
    out.append({'r': [float(r[0]), r[1], round(float(r[2]))], 'id': sid, 'n': s.name.iloc[0].title(), 'y': int(y), 't0': int(round(t0/3600)),
      't': [round((x-t0)/3600, 2) for x in s.datetime], 'la': [round(x*10) for x in s.lat], 'lo': [round(x*10) for x in s.lon],
      'v': [int(x) for x in s.wind_max_sus], 'l': [i for i, r in enumerate(s.record_id) if r == 'L'],
      'x': [i for i, r in enumerate(s.sys_status) if r == 'EX'],
      **({'r34': [f(x) for x in s.r34], 'r50': [f(x) for x in s.r50], 'r64': [f(x) for x in s.r64]} if y >= 2004 else {}),
      **({'rm': [f(x) for x in s.wind_max_radius]} if s.wind_max_radius.notna().any() else {})})
# over-water behaviour by latitude, storms of 64 kt or more: highest recorded wind and mean relative change per hour
w = d[(d.year >= 1950)].copy(); w['nxt'] = w.groupby('id').wind_max_sus.shift(-1); w['dt'] = (w.groupby('id').datetime.shift(-1)-w.datetime)/3600
land = np.unpackbits(np.frombuffer(base64.b64decode(m['land']), np.uint8), bitorder='little')[:m['nx']*m['ny']].reshape(m['ny'], m['nx'])
lm = lambda la, lo: 0 <= int((lo-m['lon0'])/.1) < m['nx'] and 0 <= int((la-m['lat0'])/.1) < m['ny'] and land[int((la-m['lat0'])/.1), int((lo-m['lon0'])/.1)]
w['land'] = [bool(lm(a, b)) for a, b in zip(w.lat, w.lon)]; w = w[(~w.land) & (w.wind_max_sus >= 64) & (w.nxt > 0) & (w.dt > 0)]
w['g'] = np.log(w.nxt/w.wind_max_sus)/w.dt; w['b'] = (w.lat//5*5).astype(int)
cap = d[d.wind_max_sus >= 64].assign(b=lambda x: (x.lat//5*5).astype(int)).groupby('b').wind_max_sus.max()
tab = {'lat': [15,20,25,30,35,40,45], 'cap': [int(cap[b]) for b in (15,20,25,30,35,40,45)], 'rate': [round(float(w[w.b == b].g.mean()), 5) for b in (15,20,25,30,35,40,45)]}
print(tab, w.groupby('b').size().to_dict())
json.dump({'sea': tab, 'storms': out}, open(sys.argv[3], 'w'), separators=(',', ':')); sys.exit(print(len(out), 'storms', sum(o['r'][1] for o in out), 'US landfalls', sum(o['y'] >= 1950 for o in out), 'since 1950'))
json.dump(out, open(sys.argv[3], 'w'), separators=(',', ':'))
print(len(out), 'storms;', sum(o['y'] >= 1950 for o in out), 'since 1950'); print(d.groupby('year').wind_max_radius.count().tail(8))
