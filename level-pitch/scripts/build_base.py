"""Unify scorecards (1877-Mar 2024) with Cricsheet ball-by-ball (gap filling + overlap audit)."""
import pandas as pd,numpy as np,json,glob,os,re
import sys
R,O=(p.rstrip('/')+'/' for p in sys.argv[1:3])  # raw downloads, tidy output
P=pd.read_csv(R+'test/players_info.csv')
oid=dict(zip(P.player_object_id,P.player_id));known=set(P.player_id)
M=[];B=[];W=[]
norm={'U.A.E.':'United Arab Emirates','P.N.G.':'Papua New Guinea','U.S.A.':'United States of America','Czech Rep.':'Czech Republic','Swaziland':'Eswatini','World-XI':'ICC World XI','Cayman Is':'Cayman Islands'}
nt=lambda s:s.map(lambda t:norm.get(t,t))
for k,f,fmt,dc in[('test','test','test','Match Start Date'),('odif','odi','odi','Match Date'),('t20i','t20i','t20i','Match Date')]:
    m=pd.read_csv(f'{R}{k}/{f}_Matches_Data.csv').rename(columns={'Match ID':'mid',dc:'date','Team1 Name':'t1','Team2 Name':'t2','Match Venue (Country)':'country','Match Venue (City)':'city','Match Winner':'winner','Match Result Text':'result'}).drop_duplicates('mid')
    b=pd.read_csv(f'{R}{k}/{f}_Batting_Card.csv').rename(columns={'Match ID':'mid','innings':'inn','batsman':'pid','fours':'f4','sixes':'f6','wicketType':'how'})
    w=pd.read_csv(f'{R}{k}/{f}_Bowling_Card.csv').rename(columns={'Match ID':'mid','innings':'inn','bowler id':'pid','conceded':'runs','wickets':'wkts','opposition':'opp'})
    for d in(m,b,w):d['fmt']=fmt;d['src']='sc'
    b['pos']=b.groupby(['mid','inn']).cumcount()+1
    M.append(m[['mid','fmt','date','t1','t2','country','city','winner','result','src']]);B.append(b[['mid','fmt','inn','team','pid','pos','runs','balls','f4','f6','isOut','how','src']]);W.append(w[['mid','fmt','inn','team','opp','pid','balls','maidens','runs','wkts','src']])
M=pd.concat(M);B=pd.concat(B);W=pd.concat(W)
M=M[M.date.notna()]  # 12 matches come with a blank header; the ball-by-ball files carry them
have=set(zip(M.fmt,M.mid))&set(zip(B.fmt,B.mid))
cc={}
for c,g in M.dropna(subset=['city','country']).groupby('city'):cc[c]=g.country.mode()[0]
pp=pd.read_csv(R+'people.csv',low_memory=False);ci={}
for r in pp.itertuples():
    ci[r.identifier]=[int(float(x)) for x in(r.key_cricinfo,r.key_cricinfo_2,r.key_cricinfo_3) if pd.notna(x) and str(x).replace('.','').isdigit()]
newp={}
def pid(name,h,team):
    for x in ci.get(h,[]):
        if x in oid:return oid[x]
    if h not in newp:newp[h]=dict(player_id=900000+len(newp),player_object_id=(ci.get(h) or [None])[0],player_name=name,team=team)
    return newp[h]['player_id']
cm=[];cb=[];cw=[];skip=0
seen=set()
for d_,fmt in[('tests_json','test'),('odis_json','odi'),('t20s_json','t20i')]:
    for p in glob.glob(f'{R}cs/{d_}/**/*.json',recursive=True):
        mid=os.path.basename(p)[:-5]
        if not mid.isdigit():skip+=1;continue
        mid=int(mid)
        if (fmt,mid) in seen:continue
        seen.add((fmt,mid))
        g=json.load(open(p));I=g['info']
        if I['gender']!='male':continue
        T=I['teams'];reg=I['registry']['people'];o=I['outcome'];tm={n:t for t in T for n in I['players'][t]}
        city=I.get('city');cm.append((mid,fmt,I['dates'][0],T[0],T[1],cc.get(city),city or I.get('venue'),o.get('winner') or o.get('eliminator'),o.get('result') or json.dumps(o.get('by')),'cs'))
        n=0
        for inn in g['innings']:
            if inn.get('super_over'):continue
            n+=1;t=inn['team'];op=T[0] if T[1]==t else T[1];bat={};bow={}
            def gb(x):
                return bat.setdefault(x,dict(pos=len(bat)+1,runs=0,balls=0,f4=0,f6=0,isOut=False,how='not out'))
            for ov in inn.get('overs',[]):
                per={}
                for dl in ov['deliveries']:
                    ex=dl.get('extras',{});r=dl['runs'];s=gb(dl['batter']);gb(dl['non_striker']);q=bow.setdefault(dl['bowler'],dict(balls=0,runs=0,wkts=0,maidens=0))
                    s['runs']+=r['batter'];s['balls']+='wides' not in ex
                    if not r.get('non_boundary'):s['f4']+=r['batter']==4;s['f6']+=r['batter']==6
                    c=r['batter']+ex.get('wides',0)+ex.get('noballs',0);q['runs']+=c;leg=not('wides' in ex or 'noballs' in ex);q['balls']+=leg
                    z=per.setdefault(dl['bowler'],[0,0]);z[0]+=leg;z[1]+=c
                    for wk in dl.get('wickets',[]):
                        k=wk['kind'];x=gb(wk['player_out'])
                        if k in('retired hurt','retired not out'):x['how']='retired not out';continue
                        x['isOut']=True;x['how']=k
                        if k not in('run out','retired out','obstructing the field','handled the ball','timed out'):q['wkts']+=1
                if len(per)==1:
                    (a,z),=per.items()
                    if z[0]==6 and z[1]==0:bow[a]['maidens']+=1
            for x,v in bat.items():cb.append((mid,fmt,n,t,pid(x,reg.get(x,x),t),v['pos'],v['runs'],v['balls'],v['f4'],v['f6'],v['isOut'],v['how'],'cs'))
            for x,v in bow.items():cw.append((mid,fmt,n,op,t,pid(x,reg.get(x,x),op),v['balls'],v['maidens'],v['runs'],v['wkts'],'cs'))
cm=pd.DataFrame(cm,columns=M.columns);cb=pd.DataFrame(cb,columns=B.columns);cw=pd.DataFrame(cw,columns=W.columns)
print('cricsheet mens',cm.fmt.value_counts().to_dict(),'skip',skip)
# overlap audit
key=['fmt','mid','inn','pid']
a=B[B.runs.notna()].merge(cb,on=key,suffixes=('','_c'));print('bat overlap',len(a),'runs eq',(a.runs==a.runs_c).mean(),'balls eq',(a.balls==a.balls_c).mean(),'out eq',(a.isOut==a.isOut_c).mean(),'pos eq',(a.pos==a.pos_c).mean())
a=W.merge(cw,on=key,suffixes=('','_c'));print('bowl overlap',len(a),'runs eq',(a.runs==a.runs_c).mean(),'wk eq',(a.wkts==a.wkts_c).mean(),'balls',(a.balls==a.balls_c).mean())
new=lambda d:d[[ (f,m) not in have for f,m in zip(d.fmt,d.mid)]]
nm=new(cm);print('added',nm.groupby('fmt').date.agg(['size','min','max']))
print('added years',nm.assign(y=nm.date.str[:4]).groupby(['fmt','y']).size().to_dict())
keep=[(f,m) in have for f,m in zip(M.fmt,M.mid)]
old=lambda d:d[[(f,m) in have for f,m in zip(d.fmt,d.mid)]]
M=pd.concat([M[keep],nm]);B=pd.concat([old(B),new(cb)]);W=pd.concat([old(W),new(cw)])
for d in(M,):
    for c in('t1','t2','country','winner'):d[c]=nt(d[c])
for d in(B,W):d['team']=nt(d.team)
W['opp']=nt(W.opp)
M=M[M.date.notna()];M['year']=M.date.str[:4].astype(int)
B=B[B.runs.notna()&B.pid.notna()];B=B.merge(M[['fmt','mid','year','t1','t2']],on=['fmt','mid']);B['opp']=np.where(B.team==B.t1,B.t2,B.t1);B=B.drop(columns=['t1','t2'])
W=W[W.pid.notna()].merge(M[['fmt','mid','year']],on=['fmt','mid'])
for d in(B,W):d['pid']=d.pid.astype(int)
for c in('runs','f4','f6'):B[c]=B[c].fillna(0).astype(int)
B['balls']=B.balls.fillna(-1).astype(int);B['out']=(B.isOut.astype(str)=='True').astype(int);B=B.drop(columns='isOut')
for c in('balls','maidens','runs','wkts'):W[c]=W[c].astype(int)
P2=P[['player_id','player_object_id','player_name','dob','country_id','bowling_style','batting_style']];N=pd.DataFrame(newp.values());P2=pd.concat([P2,N.drop(columns='team')])
use=set(B.pid)|set(W.pid);P2=P2[P2.player_id.isin(use)];print('players',len(P2),'unnamed ids',len(use-set(P2.player_id)))
P2.to_csv(O+'players.csv',index=False);M.sort_values(['date','mid']).to_csv(O+'matches.csv',index=False);B.to_csv(O+'bat.csv',index=False);W.to_csv(O+'bowl.csv',index=False)
print(M.groupby('fmt').agg(n=('mid','size'),lo=('date','min'),hi=('date','max')),len(B),len(W))
