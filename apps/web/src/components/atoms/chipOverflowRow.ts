/**
 * A contentful head's overflow row (C2b; `chipFill.ts`): the copies of what
 * left its head, laid as its body's first row, their buttons pressing the
 * head's own.
 */

/** What each overflow row last drew: the items it copies, so an unchanged fit writes nothing. */
const drawnRow = new WeakMap<HTMLElement, { items: readonly HTMLElement[]; said: string }>()

/** The attributes a fit writes on an item, cleared from its copy. */
const FIT_ATTRIBUTES = ['data-fill-item', 'data-fill-line', 'data-fill-corner', 'data-fill-out']

/**
 * Lay what left a contentful head in its body's first row (C2b): a copy of
 * each item that is out, in class order, each in a lane of its class (C2),
 * so the row reads as a strip of its own; hidden while nothing is out. The
 * copies carry no ids, and nothing a fit wrote: what they link or Peek is
 * the document's (a link, the Peek's attributes), so they work as the chip.
 */
export function writeOverflowRow(row: HTMLElement, out: readonly HTMLElement[]): void {
  const drawn = drawnRow.get(row)
  // A stepped value reads anew: the same items, their text changed, or which
  // of their options is pressed (a listing's Catalog | List).
  const said = out.map(item => `${item.textContent ?? ''}\u0001${pressedOf(item)}`).join('\u0000')
  if (
    drawn &&
    drawn.said === said &&
    drawn.items.length === out.length &&
    drawn.items.every((item, i) => item === out[i])
  ) {
    row.hidden = out.length === 0
    return
  }
  drawnRow.set(row, { items: [...out], said })
  const lanes: HTMLElement[] = []
  for (const item of out) {
    const cls = item.closest('[data-chip-class]')?.getAttribute('data-chip-class') ?? ''
    let lane = lanes[lanes.length - 1]
    if (!lane || lane.getAttribute('data-chip-class') !== cls) {
      lane = document.createElement('span')
      lane.className = 'su-chip-lane'
      lane.setAttribute('data-chip-class', cls)
      lanes.push(lane)
    }
    const copy = item.cloneNode(true) as HTMLElement
    for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
      el.removeAttribute('id')
      for (const attr of FIT_ATTRIBUTES) el.removeAttribute(attr)
      el.style?.removeProperty('--su-fill')
      el.style?.removeProperty('--su-corner-max')
    }
    copyKitButtons(copy, item)
    forwardClicks(copy, item)
    lane.append(copy)
  }
  row.replaceChildren(...lanes)
  row.hidden = out.length === 0
}

/**
 * A kit button's settings are properties, which reach its attributes a moment
 * later: one cloned before that drew the kit's own button round SU's, a button
 * inside a button. Its copy is given them outright.
 */
function copyKitButtons(copy: HTMLElement, item: HTMLElement): void {
  const kitButtons = (el: HTMLElement) => [
    ...(el.matches('st-button') ? [el] : []),
    ...el.querySelectorAll<HTMLElement>('st-button')
  ]
  const from = kitButtons(item) as (HTMLElement & { variant?: string; size?: string })[]
  for (const [i, el] of kitButtons(copy).entries()) {
    el.setAttribute('native', '')
    for (const name of ['variant', 'size'] as const) {
      const value = from[i]?.[name] ?? from[i]?.getAttribute(name)
      if (value) el.setAttribute(name, value)
    }
  }
}

/** Every toggle and here-state in an item (a sheet's in-place pages mark the shown one current). */
const MARKED = '[aria-pressed], [aria-current]'

/** Which of an item's toggles are pressed or current, as one string: a copy shows the same. */
function pressedOf(item: HTMLElement): string {
  return [...(item.matches(MARKED) ? [item] : []), ...item.querySelectorAll(MARKED)]
    .map(el => (el.matches('[aria-pressed=true],[aria-current]') ? '1' : '0'))
    .join('')
}

/** What a copy forwards: an item's buttons and links. */
const PRESSABLE = 'button,a[href]'

function pressablesOf(el: HTMLElement): HTMLElement[] {
  return [...(el.matches(PRESSABLE) ? [el] : []), ...el.querySelectorAll<HTMLElement>(PRESSABLE)]
}

/** Whether pressing a link opens it somewhere other than this tab. */
function opensElsewhere(event: MouseEvent, link: HTMLElement): boolean {
  const target = link.getAttribute('target')
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    (target !== null && target !== '_self')
  )
}

/**
 * A copy's buttons and links press the item's own (`forwards`): its handlers
 * are the item's, which the copy cannot carry, and the item re-renders its
 * value, which the next fit copies again. A link's handler is the app's
 * router: without it the copy loaded the whole page again. A press that opens
 * a link elsewhere (a new tab, a modifier) stays the copy's own.
 */
function forwardClicks(copy: HTMLElement, item: HTMLElement): void {
  const own = pressablesOf(item)
  if (own.length === 0) return
  const copies = pressablesOf(copy)
  copy.addEventListener('click', event => {
    const pressed = (event.target as Element | null)?.closest<HTMLElement>(PRESSABLE)
    const index = pressed ? copies.indexOf(pressed) : -1
    if (index < 0) return
    if (pressed?.matches('a') && opensElsewhere(event, pressed)) return
    event.preventDefault()
    own[index]?.click()
  })
}
