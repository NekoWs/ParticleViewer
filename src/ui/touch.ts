export function touchActivation(event: MouseEvent) {
  return event instanceof PointerEvent && event.pointerType === 'touch' || matchMedia('(pointer: coarse)').matches
}
