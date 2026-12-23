// A page whose tabs are its own parts (a chassis's Patterns and Homebrew):
// each tab is a link to a part (`#homebrew`), and the page shows one part.
// Until this runs, or with scripts off, that is the part the address names,
// in CSS (`:target`, `guides-patterns.css`). This holds the open part on the
// page's frame instead (`data-part`), so another link in the page (Skip to
// content) never shuts it, marks its tab as the open one, and moves the page
// on a press only when the part is out of sight (a phone's column). Loaded by
// URL from `src/reference/EntityPageFrame.tsx`, never inlined.
const tabs = [...document.querySelectorAll(".su-page-tab[href^='#']")]
const partOf = tab => tab.getAttribute('href').slice(1)
const named = () => tabs.find(tab => `#${partOf(tab)}` === location.hash)

function show(open) {
  open.closest('.su-halves')?.setAttribute('data-part', partOf(open))
  for (const tab of tabs) {
    if (tab === open) tab.setAttribute('aria-current', 'true')
    else tab.removeAttribute('aria-current')
  }
}

if (tabs[0]) {
  show(named() ?? tabs[0])
  addEventListener('popstate', () => {
    const tab = named() ?? (location.hash ? undefined : tabs[0])
    if (tab) show(tab)
  })
}

for (const tab of tabs) {
  tab.addEventListener('click', e => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    if (location.hash !== tab.hash) history.pushState(null, '', tab.hash)
    show(tab)
    const part = document.getElementById(partOf(tab))
    if (part && part.getBoundingClientRect().top > innerHeight * 0.6) part.scrollIntoView()
  })
}
