"""Pack tidy scorecards into one gzip column file read by src/core/data.ts.
   Run after build_base.py and add_missing.py. python3 -I scripts/pack_data.py <tidy dir> <out dir>"""
import sys,json,gzip,struct,numpy as np,pandas as pd
T,O=sys.argv[1].rstrip('/')+'/',sys.argv[2].rstrip('/')+'/'
M=pd.read_csv(T+'matches.csv');B=pd.read_csv(T+'bat.csv');W=pd.read_csv(T+'bowl.csv');A=pd.read_csv(T+'apps.csv');P=pd.read_csv(T+'players.csv').set_index('player_id')
F=['test','odi','t20i']
M['f']=M.fmt.map(F.index);M=M[M.t1.notna()&M.t2.notna()].sort_values(['f','date','mid']).reset_index(drop=True)
ix={(a,b):i for i,(a,b) in enumerate(zip(M.fmt,M.mid))}
teams=sorted(set(M.t1)|set(M.t2));ti={t:i for i,t in enumerate(teams)}
countries=sorted(set(M.country.dropna()));ci={c:i+1 for i,c in enumerate(countries)}
for d in(B,W,A):
    d['m']=[ix.get(k,-1) for k in zip(d.fmt,d.mid)]
t1=M.t1.values;t2=M.t2.values
def side(d,col):
    m=d.m.values;x=d[col].values
    return np.where(x==t1[m],0,np.where(x==t2[m],1,-1))
B=B[B.m>=0];W=W[W.m>=0];A=A[A.m>=0].sort_values(['m','pid']);B=B.assign(s=side(B,'team'));W=W.assign(s=side(W,'team'))
print('dropped side',(B.s<0).sum(),(W.s<0).sum());B=B[B.s>=0].sort_values(['m','inn','pos']);W=W[W.s>=0].sort_values(['m','inn'],kind='stable')
ids=sorted(set(B.pid)|set(W.pid));pi={p:i for i,p in enumerate(ids)}
mt=pd.concat([B[['pid','team']],W[['pid','team']]]).groupby('pid').team.agg(lambda s:s.value_counts().index[0])
def kind(s):
    if not isinstance(s,str):return 0
    if any(k in s for k in('offbreak','orthodox','legbreak','wrist','googly','slow')) and 'slow-medium' not in s:return 2
    return 1 if any(k in s for k in('medium','fast')) else 0
KNOWN={50281:'Steve Smith'}  # the name on his scorecards; the source files say Steven
pl=[]
for p in ids:
    r=P.loc[p] if p in P.index else None
    n=None if r is None else KNOWN.get(int(p),r.player_name);d=None if r is None else r.dob
    pl.append([n if isinstance(n,str) else '',ti[mt[p]],int(d[:4]) if isinstance(d,str) else 0,kind(None if r is None else r.bowling_style)])
def win(r):return 1 if r.winner==r.t1 else 2 if r.winner==r.t2 else 0
day=((pd.to_datetime(M.date)-pd.Timestamp('1877-01-01')).dt.days).values
cols=[('mFmt','u1',M.f),('mDay','u2',day),('mT1','u1',M.t1.map(ti)),('mT2','u1',M.t2.map(ti)),('mWin','u1',[win(r) for r in M.itertuples()]),('mHost','u1',M.country.map(ci).fillna(0)),
('bM','u2',B.m),('bPid','u2',B.pid.map(pi)),('bInfo','u1',(B.inn-1).clip(0,3)|(B.s*4)|(B.out*8)),('bPos','u1',B.pos),('bRuns','u2',B.runs),('bBalls','i2',B.balls),('b4','u1',B.f4),('b6','u1',B.f6),
('wM','u2',W.m),('wPid','u2',W.pid.map(pi)),('wInfo','u1',(W.inn-1).clip(0,3)|(W.s*4)),('wBalls','u2',W.balls),('wMdn','u1',W.maidens),('wRuns','u2',W.runs),('wWkts','u1',W.wkts),
# in the side, but neither batted nor bowled: needed for matches played
('aM','u2',A.m),('aPid','u2',A.pid.map(pi))]
head=[];body=b''
for n,t,v in cols:
    a=np.asarray(v).astype('int64');i=np.iinfo(t);assert a.min()>=i.min and a.max()<=i.max,(n,a.min(),a.max())
    a=a.astype('<'+t);pad=(-len(body))%2;body+=b'\0'*pad;head.append([n,t,len(body),len(a)]);body+=a.tobytes()
h=json.dumps(dict(cols=head,teams=teams,countries=countries,players=pl),ensure_ascii=False,separators=(',',':')).encode();h+=b' '*((-len(h)-4)%4)
raw=struct.pack('<I',len(h))+h+body;z=gzip.compress(raw,9,mtime=0);open(O+'scorecards.bin.gz','wb').write(z)
print(len(raw)/1e6,len(z)/1e6,'MB',len(M),len(B),len(W),len(ids),'unnamed',sum(1 for p in pl if not p[0]))
