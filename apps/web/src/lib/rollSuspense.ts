/**
 * The moment the dice are in the air, before any roll's result shows: the kit's
 * "Rolling…" (`kithtown/ui/rolling`) over the control that was pressed.
 *
 * `dieForTable` and `rollForTable` wait it out before they hand over a die, so
 * whatever rolls through them has it. A roll that reads a plain die by itself
 * awaits `diceInTheAir()` first. Either way the die is thrown after the wait:
 * until then nothing is written, spent or told to the table.
 *
 * The page takes no other press meanwhile, but the Stop Sign's: whatever it would change, the roll
 * under way was made before it. It is let go, never kept for later, when the
 * same spot can hold another control.
 *
 * One press is one moment, however many tables it rolls on: a roll made with no
 * press since the last landed (a reroll, the next of an Hour's) waits no more.
 */

/** Held at no wait by the unit tests (test/env.ts). */
const wait: { ms?: number } = {}

/** Sets how long the dice are in the air: 0 for none, nothing for the kit's own time. */
export function holdRollsFor(ms?: number): void {
  if (ms === undefined) delete wait.ms
  else wait.ms = ms
}

/** Whether a press has come since the dice last left the hand. True at first: the press that loaded this came before it. */
let pressed = true
/** What was last pressed; a key pressed on nothing (a shortcut) is none. */
let control: HTMLElement | undefined
/** How many moments are under way. */
let inTheAir = 0

if (typeof window !== 'undefined') {
  for (const type of ['click', 'keydown'])
    window.addEventListener(
      type,
      event => {
        const path = event.composedPath()
        // The Stop Sign, its question too, is never held up.
        if (path.some(at => at instanceof Element && at.localName === 'st-stop-sign')) return
        const on = path.find(
          at => at instanceof HTMLButtonElement || at instanceof HTMLAnchorElement
        )
        const presses =
          !(event instanceof KeyboardEvent) || event.key === 'Enter' || event.key === ' '
        if (inTheAir > 0 && presses && (on || type === 'click')) {
          event.preventDefault()
          event.stopImmediatePropagation()
          return
        }
        pressed = true
        control = on
      },
      true
    )
}

/** The runs whose dice have landed and are being read. */
let landed = 0

/**
 * Runs what a press rolls once its dice have landed: nothing it rolls waits
 * again, whatever else is pressed while it saves between them.
 */
export async function onceLanded<T>(run: () => Promise<T>): Promise<T> {
  landed += 1
  try {
    return await run()
  } finally {
    landed -= 1
  }
}

/** The longest the page waits for the dice to be fetched, the first time. */
const FETCHED_WITHIN_MS = 1000
const late = () =>
  new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error('The dice came too late')), FETCHED_WITHIN_MS)
  })

/** Shows the dice rolling, once `loaded` is, and resolves when they land. */
export function diceInTheAir(loaded?: Promise<unknown>): Promise<void> {
  if (wait.ms === 0 || typeof window === 'undefined') return Promise.resolve()
  if (!pressed || landed > 0) return Promise.resolve()
  const on = control
  const over = on?.isConnected ? { over: on } : {}
  // Rolls made together share the kit's one wait.
  inTheAir += 1
  return (
    Promise.race([late(), Promise.all([import('kithtown/ui/rolling'), loaded])])
      .then(([kit]) =>
        kit.rolling({ ...over, ...(wait.ms === undefined ? {} : { duration: wait.ms }) })
      )
      // Without its chunk (offline, or too slow to come) the roll is still made.
      .catch(() => undefined)
      .finally(() => {
        // A press made while they rolled had this moment too.
        pressed = false
        inTheAir -= 1
      })
  )
}
