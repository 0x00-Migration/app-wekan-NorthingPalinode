// Public, user-initiated keyboard pick-up/drop. Never synthesizes pointer events.
import { boardCards, currentBoardId, moveCard, readCard, sessionUser } from './dopame-wekan.js'

export async function dropPickedCard(pick, targetId, api, signal) {
  const check = () => {
    if (signal?.aborted || !pick.user || api.user() !== pick.user || api.board() !== pick.board)
      throw new Error('The board or signed-in user changed. Pick up the card again.')
  }
  check()
  const current = await api.card(pick.id, signal)
  check()
  if (current._id !== pick.id || current.boardId !== pick.board || current.listId !== pick.source || current.archived || current.deletedAt)
    throw new Error('This card changed. Close and pick it up again.')
  const groups = await api.groups(pick.board, signal)
  check()
  const dest = groups.find(({list}) => list._id === targetId)?.list
  if (!dest || dest.linkedListId || dest.archived || dest.deletedAt || targetId === pick.source)
    throw new Error('Choose a different active list on this board.')
  const moved = await api.move(pick.id, targetId, signal)
  if (moved._id !== pick.id || moved.boardId !== pick.board || moved.listId !== targetId)
    throw new Error('The destination could not be verified. Reopen the board and check.')
  return moved
}

const api = {board:currentBoardId, user:sessionUser, groups:boardCards, card:readCard, move:moveCard}
const make = (tag, value) => { const el = document.createElement(tag); el.textContent = value; return el }
const button = (name, cb) => { const el=make('button',name); el.type='button'; el.onclick=cb; return el }

function open(trigger) {
  const board=api.board(), user=api.user()
  if (!board || !user || document.getElementById('dopame-keyboard-transfer')) return
  const abort=new AbortController(), dialog=make('dialog',''), title=make('h2','Keyboard drag'), status=make('p','Loading cards…'), options=make('div','')
  let groups=[], pick=null, busy=false
  dialog.id='dopame-keyboard-transfer'; title.id='dopame-keyboard-transfer-title'
  dialog.setAttribute('aria-labelledby', title.id);status.setAttribute('role','status')
  dialog.style.cssText='max-width:min(38rem,90vw);max-height:80vh;overflow:auto;padding:1rem;background:Canvas;color:CanvasText;border:1px solid currentColor;border-radius:8px'
  const close=button('Close keyboard drag',()=>dialog.close())
  const cancel=button('Cancel pickup',()=>{pick=null;render();status.textContent='Pickup cancelled. No card moved.';options.querySelector('button')?.focus()})
  cancel.hidden=true
  const valid=()=>api.board()===board && api.user()===user
  const render=()=>{
    options.replaceChildren();cancel.hidden=!pick;close.disabled=busy;cancel.disabled=busy
    if (!valid()) {status.textContent='The board or signed-in user changed. Close this dialog.';return}
    if (!pick) {
      for (const {list,cards} of groups) {
        if (list.linkedListId) continue
        options.append(make('h3',list.title))
        for (const card of cards) options.append(button('Pick up '+card.title+' from '+list.title,()=>{
          if (!valid()) {render();return}
          pick={board,user,id:card._id,source:list._id,title:card.title}
          render();status.textContent='Holding '+card.title+'. Choose a destination, or cancel.'
          options.querySelector('button')?.focus()
        }))
      }
    } else for (const {list} of groups) {
      if (list._id===pick.source || list.linkedListId) continue
      const dest=button('Drop '+pick.title+' in '+list.title,async()=>{
        if (busy || !pick) return
        busy=true;const selected=pick
        for (const el of dialog.querySelectorAll('button')) el.disabled=true
        try {
          await dropPickedCard(selected,list._id,api,abort.signal)
          pick=null;options.replaceChildren();cancel.hidden=true
          status.textContent='Moved '+selected.title+' to '+list.title+'; destination verified.'
        } catch(error) {
          options.replaceChildren();cancel.hidden=true;status.textContent=error.message
        } finally { busy=false;close.disabled=false;close.focus() }
      })
      options.append(dest)
    }
  }
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()})
  dialog.addEventListener('close',()=>{abort.abort();dialog.remove();if(trigger.isConnected)trigger.focus()},{once:true})
  dialog.append(title,make('p','Pick up a card, then drop it into a different list. Use Tab and Enter or Space; Escape closes without starting a move.'),status,options,cancel,close)
  document.body.append(dialog);dialog.showModal()
  api.groups(board,abort.signal).then(data=>{
    if (!dialog.isConnected) return
    groups=data;status.textContent=data.some(g=>g.cards.length)?'Choose a card.':'No cards on this board.'
    render();options.querySelector('button')?.focus()
  }).catch(error=>{if(dialog.isConnected)status.textContent=error.message})
}

export function syncKeyboardDragControl() {
  const header=document.querySelector('.header-quick-access-end')
  if (!header) return
  let trigger=header.querySelector('#dopame-keyboard-drag-button')
  const available=Boolean(currentBoardId() && sessionUser())
  if (!trigger && available) {
    trigger=button('Keyboard drag',()=>open(trigger));trigger.id='dopame-keyboard-drag-button'
    trigger.setAttribute('aria-haspopup','dialog');trigger.style.cssText='font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:4px;margin-inline:4px;padding:4px 8px'
    header.append(trigger)
  }
  if (trigger) trigger.hidden=!available
}
