/**
 * What `100vw` counts past the page's own box, as `--su-scrollbar` on <html>,
 * so the page column's centred measure (`100vw` less it,
 * `partials/page-shell.css`) lands where the layout's own centring does. It is
 * the scrollbar's width where `100vw` includes the bar, and 0 where the browser
 * has taken it off already (Chrome, with a gutter always held), so `100vw`
 * itself is measured, never the window.
 */
export function trackScrollbarWidth(): void {
  const root = document.documentElement
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;width:100vw'
  // The root's box (`offsetWidth`, whole pixels), not its `clientWidth`: with
  // `scrollbar-gutter: stable` (foundation.css) Chromium reports the root's
  // clientWidth as the whole window, scrollbar and all, while its box stops at
  // the gutter.
  const measure = () => {
    root.append(probe)
    root.style.setProperty('--su-scrollbar', `${probe.offsetWidth - root.offsetWidth}px`)
    probe.remove()
  }
  measure()
  window.addEventListener('resize', measure)
  new ResizeObserver(measure).observe(root)
}
