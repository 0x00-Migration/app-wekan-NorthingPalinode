const maxBytes = 32 * 1024 * 1024
const mimeType = {
  txt: 'text/plain', md: 'text/markdown', pdf: 'application/pdf',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', mp3: 'audio/mpeg',
  m4a: 'audio/mp4', m4b: 'audio/mp4', ogg: 'audio/ogg',
  opus: 'audio/ogg', flac: 'audio/flac', wav: 'audio/wav'
}

export function allowedEntry(entry, allowed) {
  return entry?.kind === 'file' && typeof entry.name === 'string' && entry.name.length <= 255 &&
    !/[\x00-\x1f\x7f/\\]/.test(entry.name) && entry.name.lastIndexOf('.') > 0 &&
    Number.isSafeInteger(entry.size) && entry.size >= 0 && entry.size <= maxBytes &&
    allowed.includes(entry.name.split('.').pop().toLowerCase())
}

export function filePage(entries, allowed, offset = 0, pageSize = 60) {
  const all = entries.filter(entry => allowedEntry(entry, allowed))
  .sort((a, b) => a.name.localeCompare(b.name))
  return { items: all.slice(offset, offset + pageSize), total: all.length }
}

function button(label, handler) {
  const control = document.createElement('button')
  control.type = 'button'
  control.textContent = label
  control.style.cssText = 'margin:.15rem;padding:.25rem .5rem;border:1px solid #687788;border-radius:.25rem;background:#f4f7fb;color:#182638'
  control.addEventListener('click', event => {
    event.stopPropagation()
    handler()
  })
  return control
}

export function mountFolderImport(input, folders, allowedExtensions) {
  const section = document.createElement('div')
  section.style.cssText = 'padding:.25rem;max-height:12rem;overflow:auto'
  const files = document.createElement('div')
  const status = document.createElement('div')
  status.setAttribute('role', 'status')
  let generation = 0
  for (const [root, label] of folders) {
    section.append(button('Import from ' + label, async () => {
      const requested = ++generation
      files.replaceChildren()
      status.textContent = 'Reading ' + label + '…'
      try {
        const { fs } = await import('acde:fs')
        const { entries } = await fs.list(root, '')
        if (requested !== generation || !input.isConnected) return
        function renderPage(offset) {
          if (requested !== generation || !input.isConnected) return
          const { items, total } = filePage(entries, allowedExtensions, offset)
          files.replaceChildren()
          status.textContent = total > 60 ? 'Files ' + (offset + 1) + '–' + (offset + items.length) + ' of ' + total :
            total ? '' : 'No supported files up to 32 MiB in ' + label + '.'
          if (offset) files.append(button('Previous files', () => renderPage(offset - 60)))
          for (const entry of items) {
            const pick = button('Select ' + entry.name, async () => {
              for (const choice of files.querySelectorAll('button')) choice.disabled = true
              try {
                const { data } = await fs.readBytes(root, entry.name)
                if (!input.isConnected || requested !== generation) return
                if (data.byteLength !== entry.size || data.byteLength > maxBytes) throw new Error('File changed')
                const type = mimeType[entry.name.split('.').pop().toLowerCase()]
                const transfer = new DataTransfer()
                transfer.items.add(new File([data], entry.name, { type }))
                input.files = transfer.files
                input.dispatchEvent(new Event('change', { bubbles: true }))
                files.replaceChildren()
                status.textContent = ''
              } catch {
                status.textContent = 'Could not select this file. Try again or use the system file picker.'
              } finally {
                for (const choice of files.querySelectorAll('button')) choice.disabled = false
              }
            })
            files.append(pick)
          }
          if (offset + items.length < total) files.append(button('Next files', () => renderPage(offset + 60)))
        }
        renderPage(0)
      } catch {
        if (requested === generation) status.textContent = 'Folder unavailable. Use the system file picker.'
      }
    }))
  }
  section.append(status, files)
  input.before(section)
  return section
}

export function exposeFolderImport(selectInput, folders, allowedExtensions) {
  const installed = new WeakMap()
  function refresh() {
    const input = selectInput()
    if (!input || installed.get(input)?.isConnected) return
    installed.set(input, mountFolderImport(input, folders, allowedExtensions))
  }
  refresh()
  new MutationObserver(refresh).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
}
