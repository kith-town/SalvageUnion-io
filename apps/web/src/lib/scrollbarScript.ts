/**
 * The scrollbar's width, measured before the first paint, so the centred page
 * (`--su-shell-edge`, `partials/page-shell.css`) never steps sideways when the
 * page's own script measures it again (`runtime/scrollbarWidth.ts`, which says
 * why `100vw` itself is what is measured). It runs in the head's one inline
 * script, before the stylesheet, so it holds the scrollbar's room itself as
 * `foundation.css` will. No page under 80rem reads the width, so a phone's
 * scrollbar, which lies over the page, needs no case of its own.
 */
export const SCROLLBAR_SCRIPT = [
  ';(function(r,p,w){',
  "p.style.cssText='position:fixed;visibility:hidden;width:100vw';",
  "r.style.scrollbarGutter='stable';",
  'r.append(p);',
  'w=p.offsetWidth-r.offsetWidth;',
  'p.remove();',
  "r.style.scrollbarGutter='';",
  "r.style.setProperty('--su-scrollbar',w+'px')",
  "})(document.documentElement,document.createElement('div'));"
].join('')
