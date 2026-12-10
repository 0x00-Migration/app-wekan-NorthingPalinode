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
