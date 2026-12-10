import {test} from 'node:test'
import assert from 'node:assert/strict'
import {duplicateTitles, titleKey} from '../public/dopame-board-review.js'
import {restoreToolbar} from '../public/dopame-focus.js'
const card=(id,title,extra={})=>({_id:id,title,boardId:'b',...extra})
const list=(id,cards,extra={})=>({list:{_id:id,title:'Renamed '+id,boardId:'b',...extra},cards})
test('normalizes case, compatible widths and whitespace; keeps punctuation and diacritics distinct',()=>{
 assert.equal(titleKey('　ＲＥＶＩＥＷ   Plan '),'review plan')
 assert.notEqual(titleKey('Plan!'),titleKey('Plan'));assert.notEqual(titleKey('café'),titleKey('cafe'));assert.equal(titleKey(null),'')
})
test('groups by normalized name, not ids or mutable list titles; cross-scope omits same-list pairs',()=>{
 const g=[list('A',[card('1','Review Plan'),card('2','one'),card('3','ONE')]),list('B',[card('4','ＲＥＶＩＥＷ　ＰＬＡＮ'),card('5','Plan!')])]
 const before=JSON.stringify(g)
 assert.equal(duplicateTitles(g,'b').length,2)
 const [[key,rows]]=duplicateTitles(g,'b',true)
 assert.equal(key,'review plan');assert.deepEqual(rows.map(x=>x.card._id),['1','4']);assert.deepEqual(rows.map(x=>x.list.title),['Renamed A','Renamed B'])
 assert.equal(JSON.stringify(g),before)
})
test('excludes archived, linked, deleted, foreign-board, empty, or repeated IDs',()=>{
 const root=card('1','Title')
 const g=[list('A',[root,root,card('2','Title',{archived:true}),card('3','title',{boardId:'foreign'}),card('4','title',{linkedId:'foreign'}),card('5','title',{deletedAt:'y'}),card('6','')]),list('B',[card('8','title')],{linkedListId:'other'}),list('C',[card('9','title')],{boardId:'other'}),list('D',[card('10','title')],{archived:true})]
 assert.deepEqual(duplicateTitles(g,'b'),[])
})
test('stale toolbar handle resolves a visible replacement control; never focuses an inert replacement',()=>{
 let count=0
 const active={closest:()=>null,focus:()=>count++},doc={getElementById:k=>k==='same'?active:null}
 assert.equal(restoreToolbar({id:'same',isConnected:false},doc),true);assert.equal(count,1)
 active.closest=()=>({});assert.equal(restoreToolbar({id:'same',isConnected:false},doc),false);assert.equal(count,1)
})

test('renaming a list changes its display label but not cross-list membership or card identity',()=>{
 const g=[list('A',[card('1','Draft')]),list('B',[card('2','draft')])]
 g[0].list.title=g[1].list.title='Same visible name'
 assert.equal(duplicateTitles(g,'b',true)[0][1].length,2)
 g[1].list.title='Renamed after handoff'
 assert.equal(duplicateTitles(g,'b',true)[0][1][1].list.title,'Renamed after handoff')
})

test('review reader bounds work to three, preserves list order and excludes out-of-scope lists before reading',async()=>{
 const {readReviewLists}=await import('../public/dopame-board-review.js')
 const rows=Array.from({length:12},(_,i)=>({_id:String(i),boardId:'b'}))
 let pending=0,peak=0;const calls=[]
 const out=await readReviewLists([...rows,{_id:'foreign',boardId:'private'},{_id:'archived',archived:true},{_id:'linked',linkedListId:'x'}],'b',async id=>{
   calls.push(id);peak=Math.max(peak,++pending);await new Promise(done=>setTimeout(done,Number(id)%3+1));pending--;return [id]
 })
 assert.equal(peak,3);assert.deepEqual(calls,rows.map(l=>l._id));assert.deepEqual(out.map(r=>r.cards[0]),calls)
})
test('partial results never surface after denial or context switch; a fresh read succeeds',async()=>{
 const {readReviewLists}=await import('../public/dopame-board-review.js')
 const rows=Array.from({length:10},(_,i)=>({_id:String(i)})), calls=[];let inflight=0
 await assert.rejects(readReviewLists(rows,'b',async id=>{calls.push(id);if(id==='0') throw Error('denied');inflight++;await new Promise(r=>setTimeout(r,5));inflight--;return []}),/denied/)
 assert.equal(inflight,0);assert.equal(calls.length,3)
 let current=true
 assert.equal(await readReviewLists(rows,'b',async()=>{current=false;return []},()=>current),null)
 assert.equal((await readReviewLists(rows,'b',async()=>[])).length,10)
})

test('real duplicate review controls keep failure distinct from zero and recover via Refresh',async()=>{
 const {showDuplicateReview}=await import('../public/dopame-board-review-view.js')
 const controls={}, status={}, content={append(){}}
 const node=(tag,text)=>({textContent:text,append(){},replaceChildren(){},addEventListener(event,cb){this[event]=cb}})
 const selectField=(parent,label)=>controls[label]=node()
 const button=(label,click)=>controls[label]={click}
 let refuse=true;const list={_id:'s',boardId:'b'}
 await showDuplicateReview({board:{},boardId:'b',active:()=>true,content,status,selectField,element:node,button,
   link:()=>node(),boardLists:async()=>[list],listCards:async()=>{if(refuse)throw Error('service offline');return []}})
 const scope=controls['Duplicate scope'], retry=controls['Refresh duplicate review']
 assert.equal(scope.disabled,true);assert.equal(retry.disabled,false);scope.change()
 assert.match(status.textContent,/unavailable: service offline/);assert.doesNotMatch(status.textContent,/0 duplicate/)
 refuse=false;await retry.click();assert.equal(scope.disabled,false);assert.match(status.textContent,/0 duplicate title groups/)
})
