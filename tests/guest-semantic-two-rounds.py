"""WeKan native semantic test driver; only acdev inspect/act/open, not application actions, DOM or databases."""
from pathlib import Path
import os,subprocess as sp,re,time,secrets
if os.environ.get('WEKAN_DISPOSABLE_GUEST') != '1':
    raise SystemExit('Set WEKAN_DISPOSABLE_GUEST=1 only for a fresh disposable zh-CN test guest.')
P=Path(os.environ['WEKAN_QA_OUTPUT'])
P.mkdir(mode=0o700,parents=True,exist_ok=True)
evidence=P/'evidence'; evidence.mkdir(mode=0o700,exist_ok=False)
cli=os.environ.get('ACDEV','acdev')
run_suffix=secrets.token_hex(3)
credentials={r:secrets.token_urlsafe(18)+'!a2' for r in (1,2)}
def call(*argv):
    r=sp.run([cli,*argv,'--session','vm'],capture_output=True,text=True,timeout=32)
    if r.returncode: raise RuntimeError(f'{argv[0]}: '+(r.stderr+r.stdout)[-750:])
    return r.stdout
def snap(w=None):
    return call('inspect','--offscreen',*(['--window',w] if w else []))
def windows():return re.findall(r'^- window .*?\[app=wekan\].*?\[(w\d+)\]',snap(),re.M)
def save(k,data): (P/k).write_text(data)
def load(k):return (P/k).read_text().strip()
def window(k='a'):return load(k)
def note(txt):
    print(txt,flush=True)
    with (evidence/'trace.txt').open('a') as f:f.write(txt+'\n')
def lines(s):
    for l in s.splitlines():
        m=re.search(r'^(\s*)- ([\w-]+)(?: "([^"]*)")?.*\[(w\d+\.[\d.]+)\]$',l)
        if m:yield (len(m[1]),m[2],m[3] or '',m[4],l)
def locate(s,roles,labels,scope=None):
    rows=list(lines(s))
    if scope:
        off=next((i for i,r in enumerate(rows) if (r[1],r[2])==scope),None)
        if off is None:return []
        end=next((i for i in range(off+1,len(rows)) if rows[i][0]<=rows[off][0]),len(rows))
        rows=rows[off+1:end]
    roles=roles.split('|')
    return [r for r in rows if r[1] in roles and any((r[2].startswith(l[1:]) if l.startswith('^') else l[1:] in r[2] if l.startswith('~') else l==r[2]) for l in labels.split('|'))]
def find(w,roles,labels,scope=None,t=9,n=0):
    end=time.monotonic()+t
    while True:
        s=snap(w); rr=locate(s,roles,labels,scope)
        if len(rr)<=n and "too many elements" in s: rr=locate(call("inspect","--window",w),roles,labels,scope)
        if len(rr)>n:return rr[n]
        if time.monotonic()>end:
            (evidence/'last-miss.txt').write_text(s)
            raise LookupError(f'{w}: {roles} {labels!r} not found in {scope}')
        time.sleep(.4)
def ui(w,roles,labels,op='click',arg=None,scope=None,n=0,t=9):
    r=find(w,roles,labels,scope,t,n); note(f'{w}: {r[1]} «{r[2]}» {op}'+(' [filled]' if op in ['type','settext'] else ''))
    return call('act',r[3],op,*([arg] if arg is not None else []))
def see(w,needle,absent=False,t=18):
    end=time.monotonic()+t
    while True:
        s=snap(w)
        if (needle in s)!=absent:return s
        if time.monotonic()>end:
            (evidence/'last-miss.txt').write_text(s);raise AssertionError(('unexpected ' if absent else 'missing ')+needle)
        time.sleep(.5)
def capture(tag,w):
    s=snap(w);(evidence/(tag+'.txt')).write_text(s);return s
def dismiss(w):
    rr=list(lines(snap(w)))
    f=next((r for r in rr if '[focused]' in r[4]),None)
    if f:call('act',f[3],'key','Escape')
def winop(w,op):
    note(f'{w}: native window {op}')
    try: return call('act',w,op)
    except RuntimeError as exc:
        if op!='close' or 'the page went away' not in str(exc): raise
        # The renderer can disappear before the close command replies. Accept
        # only an independently observed disappearance of this exact window;
        # never replay a potentially mutating command.
        until=time.monotonic()+5
        while time.monotonic()<until:
            try: remaining=windows()
            except RuntimeError: remaining=None
            if remaining is not None and w not in remaining:
                note(f'{w}: close verified after renderer disconnected.')
                return
            time.sleep(.25)
        raise
def addlist(a,label):
    ui(a,'link|button','添加列表|Add List');ui(a,'textbox','List title','settext',label);ui(a,'button','保存|Save');see(a,'heading "'+label+'"');dismiss(a)
def addcard(a,lst,label):
    scope=('region','列表: '+lst)
    ui(a,'link|button','添加卡片到列表底部|Add Card to Bottom of List',scope=scope)
    ui(a,'textbox','Card title','settext',label);ui(a,'button','添加|Add');see(a,label);dismiss(a)
def card(a,label):ui(a,'link','~'+label);see(a,'region "卡片: '+label)
"""On a fresh disposable Dopame profile only. No acde:actions, app API, JS evaluation or direct database edits."""

def ready_login():
    end=time.monotonic()+185
    while time.monotonic()<end:
        try: ws=windows()
        except RuntimeError:
            time.sleep(1);continue
        for w in ws:
            try:
                if locate(snap(w),'link','注册|Register'):return w
            except RuntimeError:pass
        time.sleep(.6)
    raise TimeoutError('no signed-out WeKan page')
def user(round):return 'wkqa-'+run_suffix+'-'+str(round)
def password(round):return credentials[round]
def sign(round):
    a=ready_login();save('a',a);ui(a,'link','注册|Register')
    for name,val in [('用户名|Username',user(round)),('邮箱|Email',user(round)+'@example.invalid'),('密码|Password',password(round)),('密码（验证）|Password (again)',password(round))]:ui(a,'textbox',name,'settext',val)
    ui(a,'button','注册|Register');see(a,'navigation "全部看板"');note(f'R{round} PASS local signup without external email service.')
def logout(a):
    ui(a,'link','~成员设置');ui(a,'link|button','登出|退出登录|注销|退出|Sign Out|Log Out');see(a,'用户名或电子邮箱')
def signin(a,round):
    ui(a,'textbox','用户名或电子邮箱|Username or email','settext',user(round));ui(a,'textbox','密码|Password','settext',password(round));ui(a,'textbox','密码|Password','key','Return');see(a,'navigation "全部看板"');note(f'R{round} PASS explicit sign in.')
def bb(a,title):
    ui(a,'link|button','添加看板|Add Board');ui(a,'textbox','Board title','settext',title);ui(a,'button','创建|Create');see(a,'heading "'+title+'"')
def openpeer(a,round):
    ui(a,'button','New window');end=time.monotonic()+135
    while time.monotonic()<end:
        for w in windows():
            try:
                if w!=a and 'heading "Board '+str(round)+'"' in snap(w):save('b',w);winop(a,'raise');return w
            except RuntimeError:pass
        time.sleep(.7)
    raise RuntimeError('no independent peer on requested board')
def setup(round):
    a=window(); bb(a,f'Board {round}');addlist(a,'Inbox');addlist(a,'Done');addcard(a,'Inbox','Control');addcard(a,'Done','Drop target');b=openpeer(a,round);addcard(a,'Inbox','Focus');find(b,'link','~Focus',('region','列表: Inbox'),t=45);capture(f'r{round}-live-create',b)
    src=find(a,'link','~Focus',('region','列表: Inbox'));dst=find(a,'link','~Drop target',('region','列表: Done'))
    note('native act drag: '+src[2]+' => '+dst[2]);call('act',src[3],'drag',dst[3]);find(b,'link','~Focus',('region','列表: Done'),t=50);capture(f'r{round}-physical-drag',b);note(f'R{round} PASS physical drag Inbox → Done; peer observed both new card and move without refresh.')
def details(round):
    a=window();ui(a,'button','Card details');ui(a,'combobox','Card','select','Focus — Done')
    for field,value in [('Label name','Audit Label'),('Due date (ISO 8601)','2026-12-17T12:00:00Z'),('Checklist title','QA checklist'),('Checklist item','Verify the move'),('Comment',f'Round {round} note')]:ui(a,'textbox',field,'settext',value)
    ui(a,'button','Save card details','key','Return');see(a,'Changes saved and verified.',t=35);s=capture(f'r{round}-saved-details',a)
    for item in ['Audit Label','2026-12-17','QA checklist','Verify the move',f'Round {round} note']:assert item in s,item
    ui(a,'button','Open card','key','Return');see(a,'region "卡片: Focus"')
def attach(round):
    a=window();call('act',find(a,'region','卡片: Focus')[3],'scroll','2100');ui(a,'link','添加附件');ui(a,'button','Import from Downloads','key','Return');ui(a,'button','Select wekan-qa.png','key','Return');ui(a,'button','预览: wekan-qa.png','key','Return',t=30);see(a,'dialog "wekan-qa.png"');s=capture(f'r{round}-image-preview',a);assert 'img "wekan-qa.png"' in s;note(f'R{round} PASS image preview rendered.')
def verify(round,after_reopen=True):
    a=window();find(a,'link','~Focus',('region','列表: Done'));find(a,'link','~Control',('region','列表: Inbox'))
    ui(a,'button','Card details');ui(a,'combobox','Card','select','Focus — Done');s=see(a,f'Round {round} note');capture(f'r{round}-reopened-details' if after_reopen else f'r{round}-same-window-details',a)
    for item in ['Audit Label','2026-12-17','QA checklist','Verify the move',f'Round {round} note']:assert item in s,item
    ui(a,'button','Open card','key','Return');call('act',find(a,'region','卡片: Focus')[3],'scroll','2100');ui(a,'button','预览: wekan-qa.png','key','Return');see(a,'dialog "wekan-qa.png"');note(f'R{round} PASS labels, deadline, checklist, comment, card placement and image '+('after full app close/reopen.' if after_reopen else 'when reopening only the card and its preview.'))
def close_preview(a):
    s=snap(a)
    if 'dialog "wekan-qa.png"' in s:
        rows=list(lines(s)); start=next(i for i,r in enumerate(rows) if r[1]=='dialog' and r[2]=='wekan-qa.png')
        choices=[r for r in rows[start+1:] if r[1]=='button' and ('关闭' in r[2] or 'Close' in r[2])]
        if choices:call('act',choices[0][3],'key','Return')
        else:call('act',rows[start][3],'key','Escape')
        see(a,'dialog "wekan-qa.png"',absent=True)
    if 'region "卡片: Focus"' in snap(a):ui(a,'link','关闭卡片')
def filter_snapshot_matches(tree,filtered):
    # Never infer an item's absence from an empty, truncated, or different view.
    if 'too many elements' in tree:
        return False
    inbox=('region','列表: Inbox'); done=('region','列表: Done')
    if not all(locate(tree,role,name) for role,name in (inbox,done)):
        return False
    has=lambda label,scope:bool(locate(tree,'link','~'+label,scope))
    return (has('Focus',done) and has('Control',inbox) == (not filtered)
            and has('Drop target',done) == (not filtered))
def wait_filter_snapshot(w,filtered,t=18):
    end=time.monotonic()+t
    while True:
        tree=snap(w)
        if filter_snapshot_matches(tree,filtered): return tree
        if time.monotonic()>=end:
            (evidence/'last-miss.txt').write_text(tree)
            raise AssertionError(f'filter state not observed: filtered={filtered}')
        time.sleep(.4)
def filter_cards(a,round,activation="click"):
    if a!=window():raise AssertionError('Filter must be tested in the original window, not its peer')
    wait_filter_snapshot(a,False)
    arg=[] if activation=='click' else [activation]
    op='click' if not arg else 'key'
    ui(a,'button','Board filter',op,*arg);ui(a,'clickable','Audit Label')
    filtered=wait_filter_snapshot(a,True)
    (evidence/f'r{round}-{activation}-filtered.txt').write_text(filtered)
    ui(a,'button','Clear board filters',op,*arg)
    cleared=wait_filter_snapshot(a,False)
    (evidence/f'r{round}-{activation}-filter-cleared.txt').write_text(cleared)
    note(f'R{round} PASS first window {a}, {activation}: only Focus matched; clearing restored both controls.')
def filter_after_preview(a,round):
    # Same w-id is required from preview all the way through the filter/clear.
    assert a==window()
    if round==2: winop(a,'fill')
    for index,activation in enumerate(('click','Return','space')):
        if index:verify(round,after_reopen=False)
        see(a,'dialog "wekan-qa.png"');close_preview(a);filter_cards(a,round,activation)
def reopen(round):
    a,b=window(),window('b')
    winop(b,'close');winop(a,'close')
    end=time.monotonic()+25
    while windows() and time.monotonic()<end:time.sleep(.4)
    assert not windows()
    call('open','wekan');end=time.monotonic()+140
    while time.monotonic()<end:
        for w in windows():
            try:
                s=snap(w)
                if 'link "Board '+str(round)+'"' in s or 'heading "Board '+str(round)+'"' in s:
                    save('a',w)
                    if 'heading "Board '+str(round)+'"' not in s:ui(w,'link',f'Board {round}')
                    see(w,'heading "Board '+str(round)+'"');return w
            except RuntimeError:pass
        time.sleep(.6)
    raise TimeoutError('signed-in board not found following complete app shutdown')

if __name__=='__main__':
    if not __debug__:raise SystemExit('Run without -O; assertions verify test results.')
    call('open','wekan')
    for index in (1,2):
        sign(index);a=window();logout(a);signin(a,index)
        setup(index);details(index);attach(index);filter_after_preview(a,index)
        reopen(index);verify(index)
        if index==1:
            a=window();close_preview(a);logout(a)
    note('Completed both rounds; semantic snapshots and operation logs remain in the evidence directory.')
