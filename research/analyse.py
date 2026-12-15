import argparse
import csv
import json
import math
import statistics
from collections import defaultdict
from pathlib import Path

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    args=parser.parse_args()
    metadata=json.loads((args.folder/'environment.json').read_text())
    groups=defaultdict(list)
    with (args.folder/'measurements.csv').open(newline='') as stream:
        for row in csv.DictReader(stream): groups[row['framework']].append(row)
    result={'eligibleForComparison':metadata['eligibleForComparison'],'groups':{}}
    for name,rows in groups.items():
        result['groups'][name]={}
        for metric in ['activity_total_time_ms','idle_login_pss_kb']:
            values=sorted(float(row[metric]) for row in rows)
            result['groups'][name][metric]={'n':len(values),'mean':statistics.mean(values),
                'median':statistics.median(values),'sd':statistics.stdev(values) if len(values)>1 else None,
                'p95NearestRank':values[max(0,math.ceil(.95*len(values))-1)],'min':min(values),'max':max(values)}
    destination=args.folder/'summary.json'
    destination.write_text(json.dumps(result,indent=2))
    print(json.dumps(result,indent=2))

if __name__ == '__main__': main()
