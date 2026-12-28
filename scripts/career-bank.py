"""Build offline career clues from dcaribou/transfermarkt-datasets CSV archives (CC0).
Put players, clubs, appearances and transfers .csv.gz in output/career before running.
Years indicate recorded appearances or transfers, not full contract periods.
"""
import csv,gzip,json,re,unicodedata
from datetime import date
from collections import Counter
from collections import defaultdict
from pathlib import Path
root=Path(__file__).resolve().parents[1]
work=root/'output/career'
def rows(name):
    with gzip.open(work/(name+'.csv.gz'),'rt',encoding='utf8') as f:
        yield from csv.DictReader(f)
def key(s):
    return ''.join(c for c in unicodedata.normalize('NFD',s.lower()) if c.isalnum())
people={p['player_id']:p for p in rows('players') if int(p['highest_market_value_in_eur'] or 0)>=12000000}
names={c['club_id']:c['name'] for c in rows('clubs')}
apps=defaultdict(list)
if not (work/'played.json').exists():
    for a in rows('appearances'):
        if a['player_id'] in people and int(a['minutes_played'] or 0)>0:
            apps[a['player_id']].append([a['date'][:10],a['player_club_id']])
    (work/'played.json').write_text(json.dumps(apps))
apps=json.loads((work/'played.json').read_text())
moves=defaultdict(list)
for t in rows('transfers'):
    if t['player_id'] not in people:continue
    for side in ['from','to']:
        names[t[side+'_club_id']]=t[side+'_club_name']
    if t['transfer_date'][:10]<='2025-12-31':
        moves[t['player_id']].append((t['transfer_date'][:10],t['to_club_id']))
original=json.loads((root/'data/thirty-original.json').read_text(encoding='utf8'))
stars={key(a.split('(')[-1].strip(')')) for group in original['FOOTBALL_CAREERS'].values() for _,a in group}
stars.update(['neymar','heungminson','andresiniesta','paulpogba','virgilvandijk','philippe coutinho','robertocarlos'])
def rank(i):
    p=people[i]
    return (key(p['name']) in stars, int(p['highest_market_value_in_eur'] or 0)/1000000+min(len(apps[i]),600)*0.14+int(p['international_caps'] or 0)*0.25)
out=[]
seen=set()
for i in sorted(apps,key=rank,reverse=True):
    p=people[i]
    if not p['date_of_birth'] or not p['country_of_citizenship']:continue
    games=sorted(a for a in apps[i] if a[0]<'2026')
    if not games:continue
    path=[]
    counts=Counter(c for d,c in games)
    first,last=games[0][0],games[-1][0]
    events=sorted(moves[i])
    games=[(d,c) for d,c in games if counts[c]>=3]
    for idx,(d,c) in enumerate(events):
        club=names.get(c,'')
        if not club or re.search(r'Youth|\b[UYS]\d|Yth|Jgd|Res\.|Primavera|\bII+\b|\b[BC]$|Without Club|Retired|Academy|Sub-|Juv\.|Spring|Jugend|Unknown|Under |School|U-\d|Career break|Castilla|Shakhtar-3|FC 2$',club,re.I): continue
        if idx+1<len(events) and (date.fromisoformat(events[idx+1][0])-date.fromisoformat(d)).days<50:continue
        if first<=d<=last and counts[c]:continue
        if d>last and d.endswith('06-30'):continue
        if int(d[:4])-int(p['date_of_birth'][:4])<16:continue
        games.append((d,c))
    for d,c in sorted(games):
        if not names.get(c) or 'Castilla' in names[c]:continue
        if path and path[-1]['club']==names[c]: continue
        path.append({'club':names[c],'year':int(d[:4])})
    signature=tuple(k['club'] for k in path)
    if len(set(signature))<3 or signature in seen or key(p['name']) in seen:continue
    seen.add(key(p['name']))
    seen.add(signature)
    out.append(dict(id='career-'+i,name=p['name'],country=p['country_of_citizenship'],born=int(p['date_of_birth'][:4]),position=p['position'],clubs=path))
    if len(out)==500:break
(work/'pool.json').write_text(json.dumps(out,ensure_ascii=False),encoding='utf8')
aliases=json.loads((root/'scripts/career-names.json').read_text(encoding='utf8'))
# Selected senior milestones to fill gaps outside the competitions in the CSVs.
routes={
'Lionel Messi':'2004 Barcelona|2021 Paris SG|2023 Miami',
'Antoine Griezmann':'2009 Real Sociedad|2014 Atlético Madrid|2019 Barcelona|2021 Atlético Madrid',
'Erling Haaland':'2016 Bryne|2017 Molde FK|2019 Salzburg|2020 Dortmund|2022 Man City',
'Paul Pogba':'2011 Man Utd|2012 Juventus|2016 Man Utd|2022 Juventus|2025 Monaco',
'Sergio Ramos':'2004 Sevilla FC|2005 Real Madrid|2021 Paris SG|2023 Sevilla FC|2025 Monterrey',
'Cesc Fàbregas':'2003 Arsenal|2011 Barcelona|2014 Chelsea|2019 Monaco|2022 Como',
'Mesut Özil':'2006 FC Schalke 04|2008 Werder Bremen|2010 Real Madrid|2013 Arsenal|2021 Fenerbahçe|2022 Istanbul BBSK',
'Robin van Persie':'2001 Feyenoord|2004 Arsenal|2012 Man Utd|2015 Fenerbahçe|2018 Feyenoord',
'Zlatan Ibrahimović':'1999 Malmö|2001 Ajax|2004 Juventus|2006 Inter|2009 Barcelona|2010 AC Milan|2012 Paris SG|2016 Man Utd|2018 LA Galaxy|2020 AC Milan',
'Fernando Torres':'2001 Atlético Madrid|2007 Liverpool|2011 Chelsea|2014 AC Milan|2015 Atlético Madrid|2018 Sagan Tosu',
'Samir Nasri':'2004 Marseille|2008 Arsenal|2011 Man City|2016 Sevilla FC|2017 Antalyaspor|2019 West Ham|2019 RSC Anderlecht',
'Gonzalo Higuaín':'2005 River Plate|2007 Real Madrid|2016 Juventus|2018 AC Milan|2019 Chelsea|2019 Juventus|2020 Miami',
'Edinson Cavani':'2005 Danubio FC|2007 US Palermo|2010 Napoli|2013 Paris SG|2020 Man Utd|2022 Valencia|2023 Boca Juniors',
'Wesley Sneijder':'2003 Ajax|2007 Real Madrid|2009 Inter|2013 Galatasaray|2017 Nice|2018 Al-Gharafa',
'Samuel Eto\'o':'2000 RCD Mallorca|2004 Barcelona|2009 Inter|2011 Anzhi|2013 Chelsea|2014 Everton|2015 Sampdoria|2015 Antalyaspor|2018 Konyaspor',
}
assert len(out)==500 and len(aliases)==500
for n,p in enumerate(out):
    p['ar']=aliases[p['name']]
    p['level']='easy' if n<60 else 'medium' if n<180 else 'hard' if n<330 else 'expert'
    if p['name'] in routes:
        p['clubs']=[dict(year=int(s[:4]),club=s[5:]) for s in routes[p['name']].split('|')]
    for c in p['clubs']:
        c['club']={'Miami':'Inter Miami','Inter':'Inter Milan','Man Utd':'Manchester United','Paris SG':'Paris Saint-Germain','Man City':'Manchester City','Sporting':'Sporting CP','Dortmund':'Borussia Dortmund'}.get(c['club'],c['club'])
(root/'data/careers.json').write_text('[\n'+',\n'.join(json.dumps(p,ensure_ascii=False) for p in out)+'\n]\n',encoding='utf8')

