"""Time open until specified usable control is visible; only official acdev open/inspect.
Run after desktop login with the application initially closed. Use the SAME regex on both variants.
No snapshots, user contents or credentials are logged. Timeout is not translated to an arbitrary time.
"""
import argparse, json, os, re, subprocess, time
p=argparse.ArgumentParser();p.add_argument('--app',default='wekan');p.add_argument('--ready-regex',required=True);p.add_argument('--timeout',type=int,default=150)
args=p.parse_args();cli=os.getenv('ACDEV','acdev');target=re.compile(args.ready_regex,re.M)
def call(*x):
 return subprocess.run([cli,*x,'--session','vm'],capture_output=True,text=True,timeout=15)
def windows():
 r=call('inspect','--offscreen')
 if r.returncode:raise RuntimeError('desktop inspect unavailable')
 return re.findall(r'^- window .*?\[app='+re.escape(args.app)+r'\].*?\[(w\d+)\]',r.stdout,re.M)
if windows(): raise SystemExit('App window already open; initial state not comparable')
start=time.monotonic();r=call('open',args.app)
if r.returncode:raise SystemExit('acdev open failed')
polls=0
while time.monotonic()-start<args.timeout:
 polls+=1
 for w in windows():
  result=call('inspect','--window',w,'--offscreen')
  if not result.returncode and target.search(result.stdout):
   print(json.dumps(dict(usable=True,seconds=round(time.monotonic()-start,2),polls=polls,regex=target.pattern)));raise SystemExit()
 time.sleep(0.5)
print(json.dumps(dict(usable=False,timeout=args.timeout,polls=polls,regex=target.pattern)));raise SystemExit(1)
