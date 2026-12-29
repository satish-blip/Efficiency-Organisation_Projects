"""Property index on a 0.1 degree grid. Usage: python -I data_cells.py places.csv county_complete.rda mask.json out.json"""
import sys, json, base64, warnings, numpy as np, pandas as pd, rdata
warnings.filterwarnings('ignore')
p = pd.read_csv(sys.argv[1], usecols=['StateAbbr','CountyFIPS','TotalPopulation','Geolocation'])
xy = p.Geolocation.str.extract(r'\(([-\d.]+) ([-\d.]+)\)').astype(float); p['lon'], p['lat'] = xy[0], xy[1]
c = rdata.read_rda(sys.argv[2])['county_complete']
c = pd.DataFrame({k: np.asarray(c[k], float) for k in ['fips','pop2010','housing_units_2010','median_val_owner_occupied_2010']})
c['per_head'] = c.housing_units_2010 / c.pop2010 * c.median_val_owner_occupied_2010
p = p.merge(c[['fips','per_head']], left_on='CountyFIPS', right_on='fips', how='left')
miss = p[p.per_head.isna()].groupby('StateAbbr').size(); print('no county match', miss.to_dict())
ct = c[(c.fips // 1000) == 9]; ctv = (ct.per_head * ct.pop2010).sum() / ct.pop2010.sum()
p.loc[p.per_head.isna() & (p.StateAbbr == 'CT'), 'per_head'] = ctv
p = p.dropna(); p['v'] = p.TotalPopulation * p.per_head / 1e6
m = json.load(open(sys.argv[3])); land = np.unpackbits(np.frombuffer(base64.b64decode(m['land']), np.uint8), bitorder='little')[:m['nx']*m['ny']].reshape(m['ny'], m['nx'])
p = p[(p.lon > -100) & (p.lon < -66) & (p.lat > 24) & (p.lat < 47.6)]
g = p.assign(i=((p.lon - m['lon0']) / .1).astype(int), j=((p.lat - m['lat0']) / .1).astype(int))
a = g.groupby(['i','j']).apply(lambda t: pd.Series({'lon': np.average(t.lon, weights=t.v+1e-9), 'lat': np.average(t.lat, weights=t.v+1e-9), 'v': t.v.sum()})).reset_index()
sea = np.argwhere(land == 0); sea = sea[(sea[:,1] > 25)]
lat = m['lat0'] + (sea[:,0]+.5)*.1; lon = m['lon0'] + (sea[:,1]+.5)*.1
k = (lon < -66) & (lat < 45.5) & ~((lat > 40.9) & (lon < -74.5))  # drop the Great Lakes
lat, lon = lat[k], lon[k]
from scipy.spatial import cKDTree
t = cKDTree(np.c_[lat*111.2, lon*111.2*np.cos(np.radians(34))]); d, _ = t.query(np.c_[a.lat*111.2, a.lon*111.2*np.cos(np.radians(34))])
a = a[(d < 320) & (a.v > 0)]
print(len(a), 'cells; index total $bn', a.v.sum()/1000)
a = a.sort_values(['lat'])
json.dump({'lat': [round(x*100) for x in a.lat], 'lon': [round(x*100) for x in a.lon], 'v': [float('%.3g' % x) for x in a.v]}, open(sys.argv[4], 'w'), separators=(',',':'))
