import { currentBoardId, sessionUser } from './dopame-wekan.js'

export function restoreToolbar(node, doc=document) {
  const target = node?.isConnected ? node : node?.id ? doc.getElementById(node.id) : null
  if (target && !target.hidden && !target.disabled && !target.closest('[inert]')) {target.focus({preventScroll:true});return true}
  return false
}
export function focusCard(board, user, id) {
  if (!id || !board || !user || currentBoardId()!==board || sessionUser()!==user) return false
  // No interpolation into CSS selectors. Titles and labels may be duplicated/localized.
  const card = [...document.querySelectorAll('a.js-minicard[data-card-id]')].find(n=>n.dataset.cardId===id && n.getClientRects().length && !n.closest('[inert]'))
  if (!card) return false
  card.focus({preventScroll:true})
  return document.activeElement===card
}
export function installCardFocusReturn() {
  // Restore only for intentional dismissal, never on arbitrary reactive renders.
  document.addEventListener('click', event => {
    const close=event.target.closest?.('.js-close-card-details'), panel=close?.closest('.js-card-details')
    if (!panel) return
    const board=currentBoardId(), user=sessionUser()
    const parts=location.pathname.split('/')
    const id=parts.length===5 && parts[1]==='b' && parts[2]===board ? parts[4] : null
    if (!id) return
    let tries=0
    const afterClose=()=>{
      if (currentBoardId()!==board || sessionUser()!==user) return
      if (panel.isConnected && panel.getClientRects().length) { if (++tries<35) requestAnimationFrame(afterClose); return }
      const current=document.activeElement
      if (current && current!==document.body && current!==document.documentElement && current!==close && !panel.contains(current)) return
      focusCard(board,user,id)
    }
    requestAnimationFrame(afterClose)
  },true)
}
