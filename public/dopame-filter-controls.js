// Keep upstream Blaze controls and handlers as the single source of filter state.
// The separate header buttons have real native pointer/Enter/Space activation.
const actions = [
  ['dopame-open-board-filter', 'Board filter', 'a.board-header-btn.js-open-filter-view'],
  ['dopame-clear-board-filter', 'Clear board filters', 'a.board-header-btn-close.js-filter-reset']
]
function available(doc, selector) {
  return [...doc.querySelectorAll(selector)].find(el => el.isConnected &&
    !el.closest('[hidden],[inert],[aria-hidden="true"]') && el.getClientRects().length)
}
export function syncFilterControls(doc = document) {
  const host = doc.querySelector('.header-quick-access-end')
  if (!host) return
  for (const [id, name, selector] of actions) {
    let button = host.querySelector('#' + id)
    const target = available(doc, selector)
    if (!target) { if (button) button.remove(); continue }
    if (!button) {
      button = doc.createElement('button')
      button.type = 'button'; button.id = id; button.textContent = name
      button.style.cssText = 'font:inherit;color:inherit;border:1px solid currentColor;border-radius:4px;background:transparent;padding:4px 8px;margin-inline:2px'
      // Re-resolve on every user activation: board navigation can replace anchors.
      button.addEventListener('click', () => available(doc, selector)?.click())
      host.prepend(button)
    }
  }
}
