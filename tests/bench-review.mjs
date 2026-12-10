// Deterministic simulated REST latency: not a wall-clock result from the official VM.
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {readReviewLists, duplicateTitles} from '../public/dopame-board-review.js'
const lists=Array.from({length:24},(_,i)=>({_id:String(i),boardId:'b'}))
async function measure(fn) {
 let peak=0,active=0,reads=0
 const read=async id=>{reads++;peak=Math.max(peak,++active);await new Promise(done=>setTimeout(done,15));active--
  return Array.from({length:25},(_,n)=>({_id:id+'_'+n,title:'Task '+n,boardId:'b'}))}
 const start=performance.now(),groups=await fn(read)
 const out=duplicateTitles(groups,'b',true)
 assert.equal(reads,24);assert.equal(out.length,25);assert.equal(out.reduce((k,[,r])=>k+r.length,0),600)
 return {elapsed:Math.round(performance.now()-start),peak}
}
const serial=async read=>{let g=[];for(const list of lists) g.push({list,cards:await read(list._id)});return g}
const limited=read=>readReviewLists(lists,'b',read)
for(let i=0;i<5;i++) { const a=i%2?await measure(limited):await measure(serial),b=i%2?await measure(serial):await measure(limited)
 console.log(JSON.stringify({round:i+1,serial:i%2?b:a,limited:i%2?a:b}))}
