import { open } from 'acde:open'
import appWindow from 'acde:window'

const starting = document.getElementById('wekan-launch-status')
let destination = location.pathname + location.search + location.hash

appWindow.on('request', ({ kind, path }) => {
  if (kind !== 'open-board' || typeof path !== 'string') return
  const target = new URL(path, location.origin)
  if (target.origin !== location.origin || target.pathname === '/boot.html') return
  destination = target.pathname + target.search + target.hash
  if (starting) return
  const current = new URL(location.href)
  current.searchParams.delete('dopame-ready')
  if (target.href === current.href) return
  const router = globalThis.FlowRouter || globalThis.Package?.['kadira:flow-router']?.FlowRouter
  if (router?.go) router.go(destination)
  else location.assign(target.href)
})

async function waitForDatabase() {
  const retry = document.getElementById('wekan-launch-retry')
  retry.hidden = true
  starting.textContent = 'Preparing the local board database…'
  const expires = Date.now() + 60000
  while (Date.now() < expires) {
    try {
      const response = await fetch('/__dopame_ready', { cache: 'no-store' })
      if (response.status === 204) {
        const target = new URL(destination, location.origin)
        target.searchParams.set('dopame-ready', '1')
        location.replace(target.href)
        return
      }
    } catch {
      // The private socket becomes available after the bundled service starts.
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  starting.textContent = 'WeKan could not start. Retry or reopen the app.'
  retry.hidden = false
}

function openAnotherWindow() {
  return open('wekan', {
    kind: 'open-board',
    path: location.pathname + location.search + location.hash
  }, { newWindow: true }).catch(() => globalThis.alert('Could not open another WeKan window.'))
}

function installBoardControls() {
  const styles = document.createElement('style')
  styles.textContent = `
    .list-header-add .open-list-composer {
      display: inline-flex; min-width: 36px; min-height: 32px;
      align-items: center; justify-content: center; position: relative; z-index: 1;
    }
    #dopame-new-window {
      color: inherit; font: inherit; border: 1px solid currentColor; border-radius: 4px;
      background: transparent; cursor: pointer; padding: 4px 8px; white-space: nowrap;
    }
    #dopame-new-window:hover { background: #ffffff33; }
    #dopame-new-window:focus-visible { outline: 2px solid currentColor; }
    #dopame-confirm {
      position: fixed; inset: 0; z-index: 2147483647; display: grid; place-items: center;
      background: #161c24bc; color: #17212a;
    }
    body:has(> #dopame-confirm) > :not(#dopame-confirm),
    body:has(> #dopame-confirm) > :not(#dopame-confirm) * { pointer-events: none !important; }
    #dopame-confirm, #dopame-confirm * { pointer-events: auto !important; }
    #dopame-confirm section {
      width: min(420px, calc(100vw - 32px)); padding: 20px; border-radius: 8px;
      background: white; box-shadow: 0 10px 30px #0005;
    }
    #dopame-confirm p { margin: 0 0 16px; }
    #dopame-confirm footer { display: flex; justify-content: flex-end; gap: 8px; }
    #dopame-confirm button { padding: 6px 12px; cursor: pointer; }
  `
  document.head.append(styles)
  function addWindowButton() {
    const header = document.querySelector('.header-quick-access-end')
    if (!header || document.getElementById('dopame-new-window')) return
    const button = document.createElement('button')
    button.type = 'button'
    button.id = 'dopame-new-window'
    button.textContent = 'New window'
    button.addEventListener('click', openAnotherWindow)
    header.prepend(button)
  }
  new MutationObserver(addWindowButton).observe(document.body, { childList: true, subtree: true })
  addWindowButton()

  appWindow.setMenus([{
    id: 'board',
    label: 'Board',
    items: [{ id: 'duplicate-window', label: 'Open current page in another window', onSelect: openAnotherWindow }]
  }])
}

function confirmInPage(message) {
  if (document.getElementById('dopame-confirm')) return Promise.resolve(false)
  return new Promise((resolve) => {
    const previousFocus = document.activeElement
    const modal = document.createElement('div')
    modal.id = 'dopame-confirm'
    modal.innerHTML = '<section role="alertdialog" aria-modal="true" aria-labelledby="dopame-confirm-message"><p id="dopame-confirm-message"></p><footer><button type="button">Cancel</button><button type="button">Confirm</button></footer></section>'
    modal.querySelector('p').textContent = message
    const [cancel, confirm] = modal.querySelectorAll('button')
    function finish(result) {
      modal.remove()
      previousFocus?.focus()
      resolve(result)
    }
    cancel.addEventListener('click', () => finish(false))
    confirm.addEventListener('click', () => finish(true))
    modal.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        finish(false)
      } else if (event.key === 'Tab') {
        event.preventDefault()
        const next = document.activeElement === cancel ? confirm : cancel
        next.focus()
      }
    })
    document.body.append(modal)
    cancel.focus()
  })
}

if (starting) {
  document.getElementById('wekan-launch-retry').addEventListener('click', waitForDatabase)
  waitForDatabase()
} else {
  const address = new URL(location.href)
  if (address.searchParams.delete('dopame-ready')) history.replaceState(null, '', address.href)
  globalThis.dopameConfirm = confirmInPage
  installBoardControls()
}
