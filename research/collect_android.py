import argparse
import csv
import json
import random
import re
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

APPS = {
    'flutter': ('com.example.numa_superstore', '.MainActivity'),
    'react-native': ('com.numareactnative', '.MainActivity'),
    'kotlin': ('com.numa.nativeapp', '.MainActivity'),
}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--adb',default='adb')
    parser.add_argument('--serial',required=True)
    parser.add_argument('--apps',nargs='+',choices=APPS,default=list(APPS))
    parser.add_argument('--repetitions',type=int,default=30)
    parser.add_argument('--seed',type=int,default=60046)
    parser.add_argument('--warmups',type=int,default=5)
    parser.add_argument('--allow-debug-smoke',action='store_true')
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    if args.repetitions<1 or args.warmups<0: parser.error('Invalid repetition or warmup count')
    def adb(*command):
        return subprocess.run([args.adb,'-s',args.serial,*command],check=True,capture_output=True,text=True,timeout=60).stdout
    def stop_apps():
        for package,_ in APPS.values(): adb('shell','am','force-stop',package)
    def checkpoint():
        manifest['recordedTrials']=len(rows)
        manifest['expectedTrials']=len(trials)
        manifest['complete']=len(rows)==len(trials)
        manifest['eligibleForComparison']=manifest['complete'] and not any(debug.values())
        (args.output/'environment.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
        if rows:
            with (args.output/'measurements.csv').open('w',newline='',encoding='utf-8') as stream:
                writer=csv.DictWriter(stream,fieldnames=rows[0].keys());writer.writeheader();writer.writerows(rows)
    if adb('get-state').strip()!='device': raise RuntimeError('Selected device is not ready')
    debug={}
    flags={}
    for name in args.apps:
        package,_=APPS[name]
        if not adb('shell','pm','path',package).strip().startswith('package:'): raise RuntimeError(name+' is not installed')
        flags[name]=adb('shell','dumpsys','package',package)
        debug[name]='DEBUGGABLE' in flags[name]
        if debug[name] and not args.allow_debug_smoke: raise RuntimeError(name+' is still a debug build')
    args.output.mkdir(parents=True,exist_ok=False)
    props={key:adb('shell','getprop',key).strip() for key in [
        'ro.build.fingerprint','ro.build.version.sdk','ro.build.version.release','ro.product.model','ro.product.cpu.abi','ro.kernel.qemu']}
    for name,raw in flags.items(): (args.output/(name+'-package.txt')).write_text(raw,encoding='utf-8')
    for name,command in [
        ('device-meminfo',['cat','/proc/meminfo']),('device-cpuinfo',['cat','/proc/cpuinfo']),
        ('device-display',['dumpsys','display']),('device-size',['wm','size']),
        ('device-density',['wm','density']),('device-font-scale',['settings','get','system','font_scale'])]:
        (args.output/(name+'.txt')).write_text(adb('shell',*command),encoding='utf-8')
    host=subprocess.run(['node','-e',"const o=require('os');console.log(JSON.stringify({cpu:o.cpus()[0]?.model,logicalCpus:o.cpus().length,totalMemoryBytes:o.totalmem(),freeMemoryBytes:o.freemem(),windowsRelease:o.release()}));"],capture_output=True,text=True,check=True)
    trials=[(name,i+1) for i in range(args.repetitions) for name in args.apps]
    random.Random(args.seed).shuffle(trials)
    manifest={'createdUtc':datetime.now(timezone.utc).isoformat(),'serial':args.serial,'properties':props,
        'host':json.loads(host.stdout),'apps':args.apps,'seed':args.seed,'debugBuilds':debug,
        'warmupsPerApp':args.warmups,'trialOrder':trials,'scope':'Process-cold launcher activity TotalTime and idle login-screen PSS',
        'limitations':['Not disk-cold startup','Not fully usable catalogue time','Virtual device results do not establish physical-phone performance'],
        'eligibleForComparison':False,'complete':False}
    rows=[]
    checkpoint()
    adb('shell','am','force-stop','com.numa.studycontroller')
    try:
        for name in args.apps:
            package,activity=APPS[name]
            for i in range(args.warmups):
                stop_apps()
                launch=adb('shell','am','start','-W','-n',package+'/'+activity)
                (args.output/f'warmup-{name}-{i+1}.txt').write_text(launch,encoding='utf-8')
                if not re.search(r'Status:\s*ok',launch): raise RuntimeError('Warmup launch failed')
                time.sleep(2)
            stop_apps()
        for order,(name,repeat) in enumerate(trials,1):
            package,activity=APPS[name]
            stop_apps();time.sleep(2)
            launch=adb('shell','am','start','-W','-n',package+'/'+activity)
            stem=f'{order:03d}-{name}-{repeat:02d}'
            (args.output/(stem+'-launch.txt')).write_text(launch,encoding='utf-8')
            if not re.search(r'Status:\s*ok',launch): raise RuntimeError('Launch failed: '+launch)
            time.sleep(5)
            memory=adb('shell','dumpsys','meminfo',package)
            (args.output/(stem+'-memory.txt')).write_text(memory,encoding='utf-8')
            total=re.search(r'TotalTime:\s*(\d+)',launch)
            pss=re.search(r'TOTAL PSS:\s*(\d+)',memory) or re.search(r'^\s*TOTAL\s+(\d+)',memory,re.M)
            if not total or not pss: raise RuntimeError('Cannot parse measurements; retained raw output for diagnosis')
            rows.append({'order':order,'framework':name,'repetition':repeat,
                'activity_total_time_ms':int(total.group(1)),'idle_login_pss_kb':int(pss.group(1)),
                'debug_build':debug[name]})
            checkpoint()
            print(f'{order}/{len(trials)} {name}: startup={total.group(1)} ms, PSS={pss.group(1)} kB',flush=True)
            stop_apps()
    except BaseException as error:
        manifest['error']=str(error)
        raise
    finally:
        stop_apps();checkpoint()

if __name__=='__main__': main()
