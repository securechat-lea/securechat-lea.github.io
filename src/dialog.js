// A styled replacement for the browser's confirm pop-up
export function confirmDialog(message) {
  return new Promise((resolve) => {
    const box = document.createElement('dialog')
    box.className = 'confirm'
    box.innerHTML = '<form method="dialog"><p></p><div><button value="no" class="quiet">Cancel</button><button value="yes">Confirm</button></div></form>'
    box.querySelector('p').textContent = message
    box.addEventListener('close', () => {
      resolve(box.returnValue === 'yes')
      box.remove()
    })
    document.body.append(box)
    box.showModal()
  })
}
