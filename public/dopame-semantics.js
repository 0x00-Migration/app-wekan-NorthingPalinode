import { installCardFocusReturn } from './dopame-focus.js'
import { syncFilterControls } from './dopame-filter-controls.js'
import { syncKeyboardDragControl } from './dopame-keyboard-drag.js'

const controls = {
  'li.js-add-board': 'Add Board',
  '.open-list-composer, .js-add-list-here': 'Add list',
  'a.js-card-composer': 'Add card',
  'a.js-open-filter-view': 'Filter',
  'a.js-filter-reset': 'Clear filters',
  'a.js-open-card-details-menu': 'Card actions',
  'a.js-move-card': 'Move card',
  'a.js-add-labels': 'Labels',
  'a.js-add-label': 'Create label',
  'span.js-select-label': 'Select label',
  'span.js-palette-color': 'Label color',
  'a.js-due-date': 'Due date',
  'a.js-close-card-details': 'Close card details',
  'a.js-add-attachment': 'Add attachment',
  'a.js-computer-upload': 'Choose attachment files',
  'a.add-checklist-top, a.add-checklist': 'Add checklist',
  'a.add-checklist-item': 'Add checklist item',
  'a.js-open-card-details-menu': 'Card menu',
  'a.js-delete': 'Delete card',
  'a.js-archive': 'Archive card',
  'a.js-open-list-menu': 'List menu',
  'a.js-close-list': 'Archive list',
  'a.js-remove-list': 'Delete list',
  'form.js-new-comment-form [type=submit]': 'Submit comment',
  '.js-confirm': 'Confirm delete'
}

const fields = {
  '.js-new-board-title': 'Board title',
  '.list-name-input, .js-list-name': 'List title',
  'textarea.js-card-title': 'Card title',
  '.js-add-checklist textarea.js-add-checklist-item': 'Checklist title',
  'textarea.js-add-checklist-item': 'Checklist item',
  '.js-new-comment-input': 'Comment',
  'input.js-attach-file': 'Attachment files',
  '.js-edit-label-name, .js-label-name': 'Label name',
  'input.js-time-field': 'Time'
}

export function installSemantics() {
  installCardFocusReturn()
  const controlSelector = Object.keys(controls).join(', ')
  const fieldSelector = Object.keys(fields).join(', ')

  function nameControls() {
    syncKeyboardDragControl()
    syncFilterControls()
    for (const [selector, label] of Object.entries(controls)) {
      for (const node of document.querySelectorAll(selector)) {
        if (node.matches('a:not([href]), li, span') && !node.hasAttribute('role')) {
          node.setAttribute('role', 'button')
          node.setAttribute('tabindex', '0')
        }
        if (!node.hasAttribute('aria-label')) {
          node.setAttribute('aria-label', node.title || node.textContent.trim() || label)
        }
      }
    }
    for (const node of document.querySelectorAll(fieldSelector)) {
      if (!node.hasAttribute('aria-label')) {
        const selector = Object.keys(fields).find(selector => node.matches(selector))
        node.setAttribute('aria-label', fields[selector])
      }
    }
  }

  document.body.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    const control = event.target.closest(controlSelector)
    if (!control?.matches('a[role="button"]:not([href]), li[role="button"], span[role="button"]') ||
        event.target !== control || event.defaultPrevented) return
    event.preventDefault()
    control.click()
  })

  let pending = false
  const observer = new MutationObserver(() => {
    if (pending) return
    pending = true
    requestAnimationFrame(() => {
      pending = false
      nameControls()
    })
  })
  observer.observe(document.body, { subtree: true, childList: true })
  nameControls()
}
