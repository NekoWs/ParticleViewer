import type { ParticleAssets } from '../assets/particle-assets.ts'
import { textureCandidates } from '../assets/texture-reference.ts'
import { t } from '../i18n/locale.ts'
import { icon } from './layout.ts'

export function textureLibrary(assets: ParticleAssets, changed: () => void, toast: (key: string) => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#textures-dialog')!
  const search = dialog.querySelector<HTMLInputElement>('#texture-search')!
  const files = dialog.querySelector<HTMLInputElement>('#texture-files')!
  const list = dialog.querySelector<HTMLElement>('#texture-list')!
  const status = dialog.querySelector<HTMLElement>('#texture-import-status')!
  let importKey = ''

  function render() {
    search.placeholder = t('textures.search')
    status.textContent = importKey ? t(importKey) : assets.status.sources ? t('textures.imported', { count: assets.status.sources }) : ''
    const options = textureCandidates(search.value.trim(), assets.catalog)
    const rows = options.map(({ label, frames, apply }) => {
      const item = document.createElement('button')
      item.type = 'button'
      item.className = 'texture-choice'
      const name = document.createElement('code')
      name.textContent = label
      const frameCount = document.createElement('span')
      frameCount.textContent = t('textures.frames', { count: frames })
      const copy = icon('copy')
      item.append(name, frameCount, copy)
      item.title = t('textures.copy', { name: label })
      item.setAttribute('aria-label', item.title)
      item.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(apply)
          status.textContent = t('textures.copied', { name: label })
        } catch { toast('editor.copyError') }
      })
      return item
    })
    if (!rows.length) {
      const none = document.createElement('p')
      none.textContent = t('textures.noResults')
      list.replaceChildren(none)
    } else list.replaceChildren(...rows)
  }

  document.getElementById('textures')!.addEventListener('click', () => {
    render()
    dialog.showModal()
    search.focus()
  })
  document.getElementById('texture-close')!.addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close() })
  search.addEventListener('input', render)
  dialog.querySelector('#texture-import')!.addEventListener('click', () => files.click())
  files.addEventListener('change', async () => {
    if (!files.files?.length) return
    const picked = Array.from(files.files)
    files.value = ''
    importKey = 'textures.importing'
    render()
    try {
      await assets.importFiles(picked)
      importKey = ''
      changed()
    } catch { importKey = 'textures.importError' }
    render()
  })
  return { refreshLocale() { if (dialog.open) render() } }
}
