import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dropPickedCard} from '../public/dopame-keyboard-drag.js'
const pick={board:'board',user:'user',source:'from',id:'card'}
const fixture=(edit={})=>{
 const calls=[];return {calls,api:{board:()=>pick.board,user:()=>pick.user,card:async()=>({_id:'card',boardId:'board',listId:'from'}),groups:async()=>[{list:{_id:'to'}}],move:async(id,listId)=>{calls.push([id,listId]);return {_id:id,listId,boardId:'board'}},...edit}}
}
test('moves only the held card to its selected destination',async()=>{const {api,calls}=fixture();await dropPickedCard(pick,'to',api);assert.deepEqual(calls,[['card','to']])})
for(const [reason,edit] of Object.entries({account:{user:()=> 'other'},board:{board:()=> 'other'},stale:{card:async()=>({boardId:'board',listId:'changed'})},archived:{groups:async()=>[{list:{_id:'to',archived:true}}]},linked:{groups:async()=>[{list:{_id:'to',linkedListId:'x'}}]},missing:{groups:async()=>[]}}))test('rejects '+reason+' before mutation',async()=>{const {api,calls}=fixture(edit);await assert.rejects(dropPickedCard(pick,'to',api));assert.equal(calls.length,0)})
test('permission refusal or unverified destination is not success',async()=>{await assert.rejects(dropPickedCard(pick,'to',fixture({move:async()=>{throw Error('Forbidden')}}).api),/Forbidden/);await assert.rejects(dropPickedCard(pick,'to',fixture({move:async()=>({_id:'other'})}).api),/verified/)})

test('cancelled move is never sent to the server',async()=>{const abort=new AbortController();abort.abort();const {api,calls}=fixture();await assert.rejects(dropPickedCard(pick,'to',api,abort.signal));assert.equal(calls.length,0)})

test('a peer moving the selected card during the confirmation interval invalidates the selection',async()=>{
  const {api,calls}=fixture({card:async()=>({_id:'card',boardId:'board',listId:'peer-destination'})})
  await assert.rejects(dropPickedCard(pick,'to',api),/This card changed/)
  assert.deepEqual(calls,[])
})
