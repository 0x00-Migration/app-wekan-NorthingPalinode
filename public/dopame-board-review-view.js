import { duplicateTitles, readReviewLists } from './dopame-board-review.js'

export async function showDuplicateReview({board,boardId,signal,active,content,status,selectField,element,button,link,boardLists,listCards}) {
  const scope = selectField(content,'Duplicate scope',[['all','All duplicate titles'],['cross','Across different lists only']])
  const results = element('div')
  const refresh=button('Refresh duplicate review',()=>load())
  content.append(refresh,results)
  let snapshot=null, generation=0
  function render() {
    if (!active() || snapshot === null) return
    results.replaceChildren()
    const sets=duplicateTitles(snapshot,boardId,scope.value==='cross')
    for (const [,items] of sets) {
      const section=element('section')
      section.append(element('h3',items[0].card.title+' — '+items.length+' cards'))
      const ul=element('ul')
      for(const {list,card} of items) {
        const li=element('li'), anchor=link(board,card)
        li.append(element('span',list.title+': '),anchor)
        ul.append(li)
      }
      section.append(ul); results.append(section)
    }
    const count=sets.reduce((n,[,items])=>n+items.length,0)
    status.textContent=sets.length+' duplicate title groups; '+count+' candidate cards. Read-only; no cards changed.'
    if (!sets.length) results.append(element('p','No duplicate titles for this scope.'))
  }
  async function load() {
    const ticket=++generation
    refresh.disabled=true;scope.disabled=true;results.replaceChildren();status.textContent='Reading active cards…'
    try {
      const current=()=>active() && generation===ticket
      const next=await readReviewLists(await boardLists(boardId,signal),boardId,
        id=>listCards(boardId,id,signal),current)
      if (!current() || next === null) return
      snapshot=next; render()
    } catch(error) {
      if(active() && generation===ticket){snapshot=null;results.replaceChildren();status.textContent='Review unavailable: '+error.message}
    } finally {if(active() && generation===ticket){refresh.disabled=false;scope.disabled=snapshot===null}}
  }
  scope.addEventListener('change',render)
  await load()
}
