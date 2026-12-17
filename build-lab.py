"""Prepare state-level Census filters from ACS 2023 5-year summary tables."""
from pathlib import Path
import json,sys
from collections import defaultdict

def estimates(path):
    with open(path) as f:
        for line in f:
            if line.startswith("1400000US"):
                yield line[9:20], [0]+list(map(int,line.rstrip().split('|')[1::2]))

out=Path("dist/demographics")
out.mkdir(exist_ok=True)
states={key[:2] for key in json.loads(Path('dist/us/catalog.json').read_text())}
incomes={key:a[1] if a[1]>0 else None for key,a in estimates(sys.argv[2])}
records=defaultdict(dict)
for key,a in estimates(sys.argv[1]):
    if key[:2] not in states: continue
    bands=[sum(a[i]+a[i+24] for i in range(lo,hi)) for lo,hi in [(3,8),(8,14),(14,18),(18,23),(23,26)]]
    assert sum(bands)==a[1] and key in incomes
    records[key[:2]][key]=[incomes[key],*bands]
assert states==records.keys()
for state,data in records.items():
    (out/(state+'.json')).write_text(json.dumps(data,separators=(',',':')))
print(sum(map(len,records.values())), 'tracts')
