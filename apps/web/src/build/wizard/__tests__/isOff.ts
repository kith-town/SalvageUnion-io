/** Whether a builder's way on is switched off: a locked Next keeps its place in the tab order (`aria-disabled`). */
export const isOff = (button: Element) =>
  button.hasAttribute('disabled') || button.getAttribute('aria-disabled') === 'true'
