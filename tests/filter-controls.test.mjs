import test from 'node:test'
import assert from 'node:assert/strict'
import {syncFilterControls} from '../public/dopame-filter-controls.js'

function fixture() {
  const buttons = new Map(), links = new Map()
  const host = {querySelector:id => buttons.get(id.slice(1)), prepend:b=>buttons.set(b.id,b)}
  const doc = {querySelector:()=>host, querySelectorAll:s=>links.get(s)??[],
    createElement:()=>({style:{},addEventListener(type,fn){this[type]=fn},remove(){buttons.delete(this.id)}})}
  const target = (hidden=false) => ({clicks:0,isConnected:true,closest:()=>hidden,getClientRects:()=>[{}],click(){this.clicks++}})
  return {doc,buttons,links,target}
}
const open='a.board-header-btn.js-open-filter-view', reset='a.board-header-btn-close.js-filter-reset'
test('native trigger forwards once to live visible target; no stale board handler',()=>{
  const {doc,buttons,links,target}=fixture(), first=target(), second=target()
  links.set(open,[target(true),first]);syncFilterControls(doc);syncFilterControls(doc)
  assert.equal(buttons.size,1)
  const b=buttons.get('dopame-open-board-filter');assert.equal(b.type,'button')
  b.click();assert.equal(first.clicks,1)
  links.set(open,[second]);b.click();assert.equal(second.clicks,1)
  links.clear();b.click();assert.equal(second.clicks,1)
  syncFilterControls(doc);assert.equal(buttons.size,0)
})
test('clear button mirrors upstream active filter; removal does not reset on its own',()=>{
  const {doc,buttons,links,target}=fixture(), clear=target()
  links.set(open,[target()]);syncFilterControls(doc);assert.equal(buttons.size,1)
  links.set(reset,[clear]);syncFilterControls(doc);assert.equal(buttons.size,2)
  buttons.get('dopame-clear-board-filter').click();assert.equal(clear.clicks,1)
  links.delete(reset);syncFilterControls(doc);assert.equal(buttons.size,1);assert.equal(clear.clicks,1)
})
