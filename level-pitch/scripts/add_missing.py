"""Second step: adds the matches typed in scripts/extra, and writes who played in every match (apps.csv).
   python3 -I scripts/add_missing.py <raw dir> <tidy dir>"""
import pandas as pd,numpy as np,json,glob,os,ast,re,sys,collections,unicodedata
R,T=(p.rstrip('/')+'/' for p in sys.argv[1:3]);HERE=os.path.dirname(os.path.abspath(__file__))+'/extra/'
M=pd.read_csv(T+'matches.csv');B=pd.read_csv(T+'bat.csv');W=pd.read_csv(T+'bowl.csv');P=pd.read_csv(T+'players.csv')
M,B,W=(d[d.src!='typed'] for d in(M,B,W));P=P[P.player_id<950000]
ov=lambda s:int(str(s).split('.')[0])*6+int((str(s).split('.')+['0'])[1])
def read(f):
    for blk in re.split(r'^#',open(f,encoding='utf8').read(),flags=re.M)[1:]:
        L=blk.strip().split('\n');m=dict(id=int(L[0]),inns=[])
        for l in L[1:]:
            k,_,r=l.partition('|')
            if k=='M':m.update(zip(('t1','t2','date','city','country','win'),r.split('|')))
            elif k=='I':t,tot,w,o,x=r.split('|');m['inns'].append(dict(team=t,total=int(tot),w=int(w),balls=ov(o),ext=int(x),B=[],W=[],D=[]))
            elif k=='B':m['inns'][-1]['B']=[(p[0],*map(int,p[1:5]),p[5]=='o') for p in(q.split(',') for q in r.split(';'))]
            elif k=='W':m['inns'][-1]['W']=[(p[0],ov(p[1]),*map(int,p[2:5])) for p in(q.split(',') for q in r.split(';'))]
            elif k=='D':m['inns'][-1]['D']=r.split(';')
        yield m
# who is who: same side, same surname, same first name or initial, seen since 2021; the rest by hand
nm={p:n for p,n in zip(P.player_id,P.player_name) if isinstance(n,str)}
A=pd.concat([B[['pid','team','year']],W[['pid','team','year']]]);last=A.groupby('pid').year.max();by=collections.defaultdict(set)
for p,t in A[['pid','team']].drop_duplicates().itertuples(index=False):by[t].add(p)
nz=lambda s:re.sub('[^a-z ]','',unicodedata.normalize('NFKD',s.replace('-',' ')).encode('ascii','ignore').decode().lower()).split()
same={'Jaker Ali Anik':'Jaker Ali','Mohammad Saif Hassan':'Saif Hassan','Aliss Al Islam':'Al Islam','B Sai Sudharsan':'Sai Sudharsan','K Nitish Kumar Reddy':'Nithish Kumar Reddy','Nitish Reddy':'Nithish Kumar Reddy','M Prasidh Krishna':'Prasidh Krishna','Namboori Tilak Varma':'Tilak Varma','Salman Agha':'Agha Salman','PWA Mulder':'Wiaan Mulder','AM Fernando':'Asitha Fernando','BKG Mendis':'Kusal Mendis','CAK Rajitha':'Kasun Rajitha','KIC Asalanka':'Charith Asalanka','MD Shanaka':'Dasun Shanaka','MVT Fernando':'Vishwa Fernando','NGRP Jayasuriya':'Prabath Jayasuriya','PW Hasaranga':'Wanindu Hasaranga','Bilal Hassun':'Bilal Hassan','Simranjeet Singh':'SS Kang','Simranjeet Kang':'SS Kang','Sohaib Khan':'Shoaib Khan','AG Cremer':'Graeme Cremer','Fareed Malik':'Fareed Ahmad','Mohammad Saleem Safi':'Mohammad Saleem','Shahidullah Kamal':'Shahidullah','HS Dubey':'Harsh Dubey','AA Naqvi':'Antum Naqvi','Allah Ghazanfar':'AM Ghazanfar','Abdollah Ahmadzai':'Abdullah Ahmadzai','Nangeyalia Kharote':'Nangeyalia Khan','Masuku':'Ernest Masuku'}
new={'Afghanistan':['AM Ghazanfar','Abdullah Ahmadzai','Abdul Malik','Abdullah Tarakhail','Bashir Ahmad','Bilal Sami','Ijaz Ahmadzai','Ismat Alam','Khalil Gurbaz','Mohammad Akram','Mohammad Ishaq','Nangeyalia Khan','Naseer Khan Maroofkhil','Naveed Zadran','Noor Rahman','Wafiullah Tarakhil','Ziaur Rahman'],'India':['Harsh Dubey'],'Zimbabwe':['Antum Naqvi']}
kind={'AM Ghazanfar':'right-arm offbreak','Abdullah Ahmadzai':'right-arm fast-medium','Bashir Ahmad':'left-arm fast-medium','Bilal Sami':'right-arm fast-medium','Ismat Alam':'right-arm medium-fast','Nangeyalia Khan':'slow left-arm orthodox','Naveed Zadran':'right-arm fast-medium','Ziaur Rahman':'right-arm medium-fast','Harsh Dubey':'slow left-arm orthodox','Antum Naqvi':'right-arm offbreak','Khalil Gurbaz':'right-arm medium-fast'}
nid={};extra=[]
def pid(n,team):
    n=same.get(n,n)
    if n in new.get(team,()):
        if n not in nid:nid[n]=950000+len(nid);extra.append(dict(player_id=nid[n],player_name=n,bowling_style=kind.get(n)))
        return nid[n]
    w=nz(n);c=[p for p in by[team] if p in nm and last[p]>=2021 and nz(nm[p])];r=[p for p in c if nz(nm[p])==w]
    if len(r)!=1:
        s=[p for p in c if nz(nm[p])[-1]==w[-1] and (nz(nm[p])[0][0]==w[0][0] or w[0] in nz(nm[p]))];r=[p for p in s if nz(nm[p])[0]==w[0]] or s
    assert len(r)==1,(n,team,[nm[p] for p in r])
    return r[0]
T20=set(range(1389396,1389399))|set(range(1415705,1415754))|{1416077,1416079}|set(range(1512722,1512758))
tm=[];tb=[];tw=[];apps=set()
for f in('afghanistan','afghanistan-t20i'):
    for m in read(HERE+f+'.txt'):
        fmt='t20i' if f.endswith('t20i') or m['id'] in T20 else 'test' if len(m['inns'])>2 else 'odi';y=int(m['date'][:4]);mid=m['id']
        tm.append((mid,fmt,m['date'],m['t1'],m['t2'],m['country'],m['city'],m['win'] if m['win'] in(m['t1'],m['t2']) else np.nan,m['win'],'typed',y))
        for k,i in enumerate(m['inns'],1):
            t=i['team'];o=m['t2'] if t==m['t1'] else m['t1'];assert t in(m['t1'],m['t2'])
            assert sum(b[1] for b in i['B'])+i['ext']==i['total'] and sum(b[5] for b in i['B'])<=i['w'] and abs(sum(w[1] for w in i['W'])-i['balls'])<=1,(mid,t)
            for n,b in enumerate(i['B'],1):
                p=pid(b[0],t);apps.add((fmt,mid,p,t));tb.append((mid,fmt,k,t,p,n,b[1],b[2],b[3],b[4],'out' if b[5] else 'not out','typed',y,o,int(b[5])))
            for w in i['W']:
                p=pid(w[0],o);apps.add((fmt,mid,p,o));tw.append((mid,fmt,k,o,t,p,w[1],w[2],w[3],w[4],'typed',y))
            for n in i['D']:apps.add((fmt,mid,pid(n,t),t))
M=pd.concat([M,pd.DataFrame(tm,columns=['mid','fmt','date','t1','t2','country','city','winner','result','src','year'])[list(M.columns)]])
B=pd.concat([B,pd.DataFrame(tb,columns=['mid','fmt','inn','team','pid','pos','runs','balls','f4','f6','how','src','year','opp','out'])[list(B.columns)]])
W=pd.concat([W,pd.DataFrame(tw,columns=['mid','fmt','inn','team','opp','pid','balls','maidens','runs','wkts','src','year'])[list(W.columns)]])
print('typed matches',len(tm),collections.Counter(x[1] for x in tm),'new players',len(nid))
# the sides, from the published elevens; replacements who took part count, as they do in official figures
PI=pd.read_csv(R+'test/players_info.csv');oid=dict(zip(PI.player_object_id,PI.player_id));ci={}
newp={int(o):p for p,o in zip(P.player_id,P.player_object_id) if p>=900000 and pd.notna(o)}
for r in pd.read_csv(R+'people.csv',low_memory=False).itertuples():ci[r.identifier]=[int(float(x)) for x in(r.key_cricinfo,r.key_cricinfo_2,r.key_cricinfo_3) if pd.notna(x) and str(x).replace('.','').isdigit()]
side={(f,m):(a,b) for f,m,a,b in M[['fmt','mid','t1','t2']].itertuples(index=False)};src=dict(zip(zip(M.fmt,M.mid),M.src))
for k,f,fmt in[('test','test','test'),('odif','odi','odi'),('t20i','t20i','t20i')]:
    x=pd.read_csv(f'{R}{k}/{f}_Matches_Data.csv').drop_duplicates('Match ID')
    for mid,a,b in x[['Match ID','Team1 Playing 11','Team2 Playing 11']].itertuples(index=False):
        if src.get((fmt,mid))!='sc':continue
        for t,s in zip(side[fmt,mid],(a,b)):
            if isinstance(s,str):apps|={(fmt,mid,int(float(q)),t) for q in ast.literal_eval(s) if str(q).strip() and str(q)!='nan'}
lost=0;names={(n,t):p for p,n in nm.items() if p>=900000 for t in by if p in by[t]}
for d,fmt in[('tests_json','test'),('odis_json','odi'),('t20s_json','t20i')]:
    for p in glob.glob(f'{R}cs/{d}/**/*.json',recursive=True):
        mid=os.path.basename(p)[:-5]
        if not mid.isdigit() or src.get((fmt,int(mid)))!='cs':continue
        mid=int(mid);I=json.load(open(p))['info'];reg=I['registry']['people']
        for t,t2 in zip(I['teams'],side[fmt,mid]):
            for n in I['players'][t]:
                q=next((oid.get(x) or newp.get(x) for x in ci.get(reg.get(n),[]) if x in oid or x in newp),None) or names.get((n,t2))
                if q:apps.add((fmt,mid,q,t2))
                else:lost+=1
rows={(f,m,p) for d in(B,W) for f,m,p in d[['fmt','mid','pid']].drop_duplicates().itertuples(index=False)};known=set(B.pid)|set(W.pid)
only=sorted((f,m,p,t) for f,m,p,t in apps if (f,m,p) not in rows and p in known)
print('in a side but never batted or bowled in the match',len(only),'names not matched',lost)
P=pd.concat([P,pd.DataFrame(extra)]);P.to_csv(T+'players.csv',index=False);M.sort_values(['date','mid']).to_csv(T+'matches.csv',index=False);B.to_csv(T+'bat.csv',index=False);W.to_csv(T+'bowl.csv',index=False)
pd.DataFrame(only,columns=['fmt','mid','pid','team']).to_csv(T+'apps.csv',index=False)
