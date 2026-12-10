"""In a disposable guest after the two-round suite, exercise real GUI controls only."""
import importlib.util, os, pathlib, time
if os.environ.get('WEKAN_DISPOSABLE_GUEST') != '1':
    raise SystemExit('Disposable synthetic guest required')
path = pathlib.Path(__file__).with_name('guest-semantic-two-rounds.py')
spec = importlib.util.spec_from_file_location('native', path)
q = importlib.util.module_from_spec(spec)
spec.loader.exec_module(q)
def board_windows():
    return [w for w in q.windows() if 'heading "Board 2"' in q.snap(w)]
ws = board_windows()
if not ws:
    for w in q.windows():
        if 'link "Board 2"' in q.snap(w):
            q.ui(w,'link','Board 2'); q.see(w,'heading "Board 2"'); break
ws = board_windows()
assert ws, 'Open synthetic Board 2 before testing'
a=ws[0]; q.close_preview(a)
if len(ws)<2:
    q.ui(a,'button','New window')
for _ in range(80):
    ws=board_windows()
    if len(ws)>=2:break
    time.sleep(.5)
assert len(ws)>=2
b=next(w for w in ws if w!=a)
def at(w,l):return q.find(w,'link','~Focus',('region','列表: '+l),t=30)
def btn(w,name):q.ui(w,'button',name,'key','Return')
def select(w,src,dst):
    btn(w,'Move card to another list');btn(w,'Move Focus from '+src)
    btn(w,'Move Focus from '+src+' to '+dst)
def confirm(w,src,dst):
    btn(w,'Confirm move Focus from '+src+' to '+dst)
    q.see(w,'destination verified.')
    btn(w,'Close move card')
at(a,'Done');at(b,'Done');select(a,'Done','Inbox');btn(a,'Cancel move')
btn(a,'Close move card');at(a,'Done');at(b,'Done');q.note('PASS cancel: both windows still show Focus in Done')
select(a,'Done','Inbox');select(b,'Done','Inbox');confirm(b,'Done','Inbox')
btn(a,'Confirm move Focus from Done to Inbox');q.see(a,'This card changed.')
btn(a,'Close move card');at(a,'Inbox');at(b,'Inbox');q.note('PASS exact stale selection refused; both windows show Focus in Inbox')
select(a,'Inbox','Done');confirm(a,'Inbox','Done');at(a,'Done');at(b,'Done')
q.note('PASS confirmed move back and independent peer readback; fixture restored')
