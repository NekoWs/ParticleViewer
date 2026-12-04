export function suppressOrbitContextMenu(canvas: HTMLCanvasElement) {
  const owner = canvas.ownerDocument
  let sceneGesture = false
  owner.addEventListener('mousedown', event => {
    if (event.button === 2) sceneGesture = event.target === canvas
  }, { capture: true })
  owner.addEventListener('contextmenu', event => {
    // Releasing capture can leave the context menu targeted at another panel.
    if (sceneGesture && event.button === 2) {
      event.preventDefault()
      sceneGesture = false
    }
  }, { capture: true })
  owner.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') sceneGesture = false
  }, { capture: true })
}
