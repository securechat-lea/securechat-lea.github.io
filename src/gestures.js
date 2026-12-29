// Long-press or right-click opens a menu; a sideways swipe runs an action
let active = null
let swallowClick = false

function finish() {
  const gesture = active
  active = null
  if (gesture) {
    clearTimeout(gesture.timer)
    gesture.element.style.transform = ''
  }
  return gesture
}

export function gestures(onMenu, onSwipe, rightOnly, ignore) {
  return {
    onPointerDown(e) {
      swallowClick = false
      if (e.pointerType === 'mouse' || e.target.closest(ignore)) return
      active = { element: e.currentTarget, x: e.clientX, y: e.clientY, distance: 0 }
      active.timer = setTimeout(() => { finish(); swallowClick = true; onMenu() }, 500)
    },
    onPointerMove(e) {
      if (!active) return
      const dx = e.clientX - active.x
      if (Math.hypot(dx, e.clientY - active.y) > 10) clearTimeout(active.timer)
      if (!onSwipe) return
      active.distance = Math.max(rightOnly ? 0 : -80, Math.min(80, dx))
      active.element.style.transform =
        Math.abs(active.distance) > 10 ? `translateX(${active.distance}px)` : ''
    },
    onPointerUp() {
      const gesture = finish()
      if (gesture && Math.abs(gesture.distance) >= 50) {
        swallowClick = true
        onSwipe()
      }
    },
    onPointerCancel: finish,
    onContextMenu(e) {
      e.preventDefault()
      finish()
      onMenu()
    },
    onClickCapture(e) {
      if (!swallowClick) return
      swallowClick = false
      e.preventDefault()
      e.stopPropagation()
    },
  }
}
