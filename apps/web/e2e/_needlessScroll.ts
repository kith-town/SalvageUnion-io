import type { Page } from '@playwright/test'
import { needlessScroll } from 'kithtown/gates/playwright'
import type { Finding } from './_findings'
import { fromFaults } from './_findings'

/**
 * No needless scrolling (Jrvs, AGENTS.md): a page scrolls only when its content
 * demands it, and on a short page the footer stands at the foot of the screen,
 * in the flow, never fixed. Two measures:
 *
 * - `needless-scroll`: the kit's (`kithtown/gates/playwright`): the footer, and
 *   a `main` taller than its children.
 * - `empty-room`: a page that scrolls over more than `ROOM` of nothing above its
 *   footer, or only over the nothing under its footer's last line. The kit reads
 *   `main`'s own children, so a block inside one of them that holds height it
 *   does not fill (a `min-height`) passes there.
 */

/** The most a page leaves under its last content: the paddings of its blocks, 122px at most today. */
const ROOM = 160

/** Runs in the page: the empty height above its footer, and under the footer's own last line. */
function scanEmptyRoom(room: number): string[] {
  const root = document.documentElement
  const over = root.scrollHeight - innerHeight
  if (over <= 1) return []
  const footer = [...document.querySelectorAll('footer')]
    .filter(f => !f.closest('main, article, section, aside'))
    .at(-1)
  if (!footer) return []

  /** Where the last thing drawn in `within` ends (text, a control, a picture), no lower than `floor`. */
  const lastDrawn = (within: Element, floor: number): number => {
    let last = Number.NEGATIVE_INFINITY
    const reach = (box: DOMRect) => {
      if (box.width > 1 && box.height > 1 && box.bottom <= floor + 1)
        last = Math.max(last, box.bottom)
    }
    const walk = document.createTreeWalker(within, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (node instanceof Element) {
        // A custom element with no children draws all it shows itself. One with children is
        // a frame round them, however tall: they are read instead.
        if (
          (node.shadowRoot && !node.childElementCount) ||
          node.matches('img, svg, canvas, video, input, select, textarea, button')
        )
          reach(node.getBoundingClientRect())
      } else if (node.textContent?.trim() && node.parentElement?.checkVisibility()) {
        const range = document.createRange()
        range.selectNodeContents(node)
        reach(range.getBoundingClientRect())
      }
    }
    return last
  }

  // At the foot of the page a sticky bar (a wizard's) stands in its own place, not over the content.
  scrollTo(0, root.scrollHeight)
  const { top, bottom } = footer.getBoundingClientRect()
  const above = Math.round(top - lastDrawn(document.querySelector('main') ?? document.body, top))
  const under = Math.round(bottom - lastDrawn(footer, bottom))
  scrollTo(0, 0)

  const faults: string[] = []
  if (above > room)
    faults.push(`the page scrolls, with ${above}px of nothing between its content and its footer`)
  if (over <= under)
    faults.push(`the page scrolls ${over}px, only over the ${under}px of nothing under its footer`)
  return faults
}

async function measure(page: Page): Promise<Finding[]> {
  return [
    ...fromFaults(await needlessScroll(page), 'needless-scroll'),
    ...fromFaults(await page.evaluate(scanEmptyRoom, ROOM), 'empty-room')
  ]
}

/** How long a finding must stand to be one, in ms. */
const STANDS = 3000

/**
 * The findings that stand: a page may still be drawing a section when it is at rest (an
 * NPC's sheet in Edit mounts its columns a beat late), so one with a finding is read
 * again until it has none or `STANDS` have passed.
 */
export async function findNeedlessScroll(page: Page): Promise<Finding[]> {
  const deadline = Date.now() + STANDS
  let found = await measure(page)
  while (found.length > 0 && Date.now() < deadline) {
    await page.waitForTimeout(250)
    found = await measure(page)
  }
  return found
}
