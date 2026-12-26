"""Summarise the saved mirror-paired simulations. No new simulator input."""
import csv, gzip, io, json, statistics, sys
from pathlib import Path
from collections import defaultdict, Counter

root = Path(sys.argv[1] if len(sys.argv)>1 else 'docs/evidence-v3.23.0/balance')
jobs = ['sig_stormcloud','sig_blackfang','sig_tagbomb','sig_baseball']
def load(name):
    with gzip.open(root/(name+'.json.gz')) as stream:
        return json.load(stream)
def save(name, header, rows):
    with open(root/name,'w',newline='',encoding='utf-8') as stream:
        out=csv.writer(stream,lineterminator='\n')
        out.writerow(header.split())
        out.writerows(rows)

old, after = load('baseline322'),load('regression')
assert len(old)==len(after)==1225
diff=[]
for a,b in zip(old,after):
    assert a['seed']==b['seed']
    pair=[x['classId'] for x in a['players']]
    if a!=b:
        assert set(pair)&{'sig_taichi','sig_shooter'}
        diff.append([a['seed'],*pair,a['ticks'],b['ticks'],a['players'][0]['won'],b['players'][0]['won']])
save('regression.csv','seed left right ticks322 ticks323 leftWon322 leftWon323',diff)
print(len(diff),'deltas; unrelated: 0')
summaries=[]
details=[]
parties=[]
timeline=io.StringIO()
clock=csv.writer(timeline,lineterminator='\n')
clock.writerow('trial kind seed flip ticks seconds intervalTicks scheduledFrames'.split())
for trial in ['initial','cycle1','cycle2','hold']:
    rows=load(trial)
    for row in rows:
        # Server cadence, with the opening snapshot and one deduplicated final frame.
        interval=12 if len(row['players'])==4 else 6
        ticks=row['ticks']
        frames=1+(ticks+interval-1)//interval
        assert 0<ticks<=2400 and frames<=402
        clock.writerow([trial,row['kind'],row['seed'],int(row['flip']),ticks,round(ticks/60,3),interval,frames])
    hist=Counter(row['kind'] for row in rows)
    print(trial,hist)
    if trial!='initial':
        assert hist==dict(duel=9888,mirror=192,duo=2592,low=144,bw=144,same=144)
    slot=lambda r,k: next(b for b in r['players'] if b['slot']==k)
    for kind in ('duel','duo'):
        for job,key in zip(jobs,['hits','devours','enemy','homer']):
            subset=[(r,b) for r in rows if r['kind']==kind for b in r['players']
                    if b['classId']==job and (kind!='duo' or b['slot']=='s0')]
            n=len(subset)
            if trial!='initial':
                assert n==(2544 if kind=='duel' else 648)
            pairs=defaultdict(int)
            stats=Counter()
            opp=defaultdict(list)
            for r,b in subset:
                pairs[r['seed']]+=b['won']/2
                stats.update(b['stats'])
                if trial=='hold' and kind=='duo':opp[slot(r,'s1')['classId']].append(b['won'])
            if opp:
                assert len(opp)==54
                for mate,results in sorted(opp.items()):
                    assert len(results)==12
                    parties.append([job,mate,len(results),sum(results),round(100*statistics.mean(results),2)])
            pct=lambda fn: round(100*sum(fn(r,b) for r,b in subset)/n,2)
            long=[b for r,b in subset if r['ticks']>=1200]
            won=pct(lambda r,b:b['won'])
            se=statistics.stdev(pairs.values())/len(pairs)**.5
            summaries.append([trial,kind,job,n,won,round(100*se,2),round(statistics.mean(r['ticks'] for r,b in subset)/60,2),
                              round(statistics.mean(b['damage'] for r,b in subset),1),
                              round(statistics.mean(b['lost'] for r,b in subset),1),
                              key,pct(lambda r,b:b['stats'][key]>0),len(long),round(100*sum(b['stats'][key]>0 for b in long)/len(long),2),
                              pct(lambda r,b:b['cause']=='three-outs'),pct(lambda r,b:r['reason']=='decision_time' and b['won']),
                              pct(lambda r,b:b.get('elim') is not None) if trial!='initial' else ''])
            if trial=='hold':
                print(*summaries[-1][:15])
                for k,v in sorted(stats.items()):
                    details.append([kind,job,k,v,round(v/n,3)])
save('summary.csv','trial kind job games winPct pairedSEpp seconds damage risk condition triggeredPct longGames longTriggeredPct threeOutPct timeWinsPct eliminatedPct',summaries)
save('conditions.csv','kind job metric count perAppearance',details)
save('partners.csv','job partner games wins winPct',parties)
(root/'timeline.csv.gz').write_bytes(gzip.compress(timeline.getvalue().encode(),mtime=0))
