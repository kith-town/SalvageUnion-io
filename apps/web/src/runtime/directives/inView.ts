/**
 * `client:inView` — Astro's `client:visible` for an island whose wrappers may
 * draw no box: an entity's card stands straight on its page's grid
 * (`display: contents`, `split-frame.css`), and an element with no box never
 * intersects, so Astro's own directive never mounted it. This one watches the
 * first boxes inside.
 *
 * Registered by `astro/build/islandDirectives.ts`, and inlined by Astro.
 */

import type { ClientDirective } from 'astro'

/** The outermost elements under `el` that draw a box. */
function boxesIn(el: Element): Element[] {
  return [...el.children].flatMap(child => {
    const { display } = getComputedStyle(child)
    if (display === 'none') return []
    return display === 'contents' ? boxesIn(child) : [child]
  })
}

const inView: ClientDirective = (load, _options, el) => {
  let mounted = false
  const mount = () => {
    if (mounted) return
    mounted = true
    observer.disconnect()
    removeEventListener('resize', watch)
    void load().then(run => run())
  }
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) mount()
  })
  // A window made wider or narrower can take a watched wrapper's box away, so
  // the boxes are found again. With none at all there is nothing to wait for.
  function watch() {
    observer.disconnect()
    const boxes = boxesIn(el)
    if (boxes.length === 0) mount()
    for (const box of boxes) observer.observe(box)
  }
  addEventListener('resize', watch)
  watch()
}

/** Astro loads it by path (`astro/build/islandDirectives.ts`). @public */
export default inView
