"""Observe an independently identified window WITHOUT raising, navigating or refreshing it.
Two potentially simultaneous windows must not get conflated. Use bounded patterns and do not print user content.
"""
import argparse, json, os, re, subprocess, time
p=argparse.ArgumentParser();p.add_argument('--window',required=True);p.add_argument('--within',required=True);p.add_argument('--match',required=True);p.add_argument('--timeout',type=int,default=45);args=p.parse_args()
if not re.fullmatch(r'w[0-9]+',args.window):p.error('invalid window handle')
region=re.compile(args.within);needle=re.compile(args.match)
def has(tree):
 lines=tree.splitlines()
 for i,line in enumerate(lines):
  if not region.search(line):continue
  indent=len(line)-len(line.lstrip())
  for child in lines[i+1:]:
   if not child.strip():continue
   if len(child)-len(child.lstrip())<=indent:break
   if needle.search(child):return True
 return False
start=time.monotonic();n=0
while time.monotonic()-start<args.timeout:
 n+=1;r=subprocess.run([os.getenv('ACDEV','acdev'),'inspect','--window',args.window,'--offscreen','--session','vm'],capture_output=True,text=True,timeout=15)
 if r.returncode==0 and has(r.stdout):
  print(json.dumps(dict(observed=True,seconds=round(time.monotonic()-start,2),polls=n)));raise SystemExit()
 time.sleep(.5)
print(json.dumps(dict(observed=False,timeout=args.timeout,polls=n)));raise SystemExit(1)
