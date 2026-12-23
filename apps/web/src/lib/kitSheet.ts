/** How long a page waits for the sheet's layout before it is drawn without it. */
const LAYOUT_MS = 2000

/**
 * The shared sheet layout's code (`st-sheet`, off the app's entry chunk with
 * its Lit). A sheet's route waits for it: drawn without it, the side half
 * stands across the page and jumps into place as the code lands.
 */
export function kitSheet(): Promise<void> {
  return Promise.race([
    import('kithtown/ui/sheet').then(
      () => undefined,
      () => undefined
    ),
    new Promise<void>(resolve => setTimeout(resolve, LAYOUT_MS))
  ])
}
