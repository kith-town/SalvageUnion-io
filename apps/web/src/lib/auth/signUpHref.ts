import { SIGN_IN_PAGES } from './paths'

/**
 * Create account's address from the page at `location`, which the new account
 * comes back to; from one of the sign-in pages, where that page was headed.
 */
export function signUpHref({ pathname, search }: Pick<Location, 'pathname' | 'search'>): string {
  const here = pathname.endsWith('/') ? pathname : `${pathname}/`
  const to = Object.values<string>(SIGN_IN_PAGES).includes(here)
    ? new URLSearchParams(search).get('to')
    : pathname === '/'
      ? null
      : `${pathname}${search}`
  return to ? `${SIGN_IN_PAGES.signUp}?to=${encodeURIComponent(to)}` : SIGN_IN_PAGES.signUp
}

/** On a served page no React listens: sets the address of the link pressed, as it is pressed. */
export function watchCreateAccount(doc: Document = document): void {
  const aim = (event: Event) => {
    const link =
      event.target instanceof Element ? event.target.closest('[data-create-account]') : null
    link?.setAttribute('href', signUpHref(window.location))
  }
  doc.addEventListener('click', aim, true)
  doc.addEventListener('auxclick', aim, true)
}
