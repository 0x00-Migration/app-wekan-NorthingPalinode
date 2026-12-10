"""On a disposable, already signed-in Board 2 fixture from guest-semantic-two-rounds.py."""
import os,sys,time,pathlib,importlib.util
if os.environ.get('WEKAN_DISPOSABLE_GUEST')!='1':raise SystemExit('Synthetic guest only')
p=pathlib.Path(__file__).with_name('guest-semantic-two-rounds.py')
s=importlib.util.spec_from_file_location('native',p);q=importlib.util.module_from_spec(s);s.loader.exec_module(q)
def wait(f):
 for _ in range(60):
  v=f()
  if v:return v
  time.sleep(.5)
 raise TimeoutError('missing expected native UI')
def board(w):return 'heading "Board 2"' in q.snap(w)
ws=wait(q.windows);a=next((w for w in ws if board(w)),None)
if not a:
 a=ws[0];q.ui(a,'link','Board 2');q.see(a,'heading "Board 2"')
q.close_preview(a)
def btn(w,label):q.ui(w,'button',label,'key','Return')
def put(w,l,title):
 scope=('region','列表: '+l);q.call('act',w,'raise')
 q.ui(w,'link|button','添加卡片到列表底部|Add Card to Bottom of List',scope=scope)
 q.ui(w,'textbox','Card title','settext',title);btn(w,'添加|Add')
 q.find(w,'link','~'+title.split('　')[0],scope,t=35);q.dismiss(w)
def ui_review(w):btn(w,'Board tools');btn(w,'Duplicate title review')
def check(w,group,card):
 q.see(w,f'{group} duplicate title groups; {card} candidate cards.');return q.snap(w)
ui_review(a);check(a,0,0);btn(a,'Close board tools')
q.ui(a,'button','New window')
b=wait(lambda:next((w for w in q.windows() if w!=a and board(w)),None))
q.addlist(b,'Review West');q.addlist(b,'Review East')
put(b,'Review West','Budget review');put(b,'Review West','Weekly notes');put(b,'Review West','WEEKLY NOTES')
q.call('act',a,'raise');ui_review(a);check(a,1,2)
q.ui(a,'combobox','Duplicate scope','select','Across different lists only');check(a,0,0)
q.call('act',b,'raise');put(b,'Review East','ＢＵＤＧＥＴ　ＲＥＶＩＥＷ')
q.call('act',a,'raise');btn(a,'Refresh duplicate review');result=check(a,1,2)
for item in ['Review West:','Review East:','Budget review','ＢＵＤＧＥＴ']:assert item in result,item
assert 'Weekly notes — ' not in result
q.capture('cross-list-unicode-match',a)
q.ui(a,'combobox','Duplicate scope','select','All duplicate titles');check(a,2,4)
btn(a,'Close board tools')
for w in (a,b):
 q.find(w,'link','~Budget review',('region','列表: Review West'))
 q.find(w,'link','~ＢＵＤＧＥＴ',('region','列表: Review East'))
q.note('PASS two original lists, four unmodified cards, normalized Unicode/case matches, same-list exclusion, peer add + Refresh, no board-1 false positives.')
