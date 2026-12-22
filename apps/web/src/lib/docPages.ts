import { compositionsCopy } from '../messages/components-compositions'

/**
 * The site's own pages every page foot and menu links to: the reference
 * pages' footer, the app's footer, phone drawer and account menu, and the
 * account menu on the reference pages all read these. Root-relative: they are
 * pages of this origin, whichever deployment served it.
 */
export const DOC_PAGES = {
  /** Short pages on using the site (`messages/how-to.ts`); the Union bar's right side links it too. */
  howToUse: { label: compositionsCopy('howToUse'), href: '/how-to-use/' },
  changelog: { label: 'What’s new', href: '/changelog/' },
  api: { label: 'API', href: '/api/' },
  discord: { label: 'Discord', href: '/bot/' },
  about: { label: 'About', href: '/about/' },
  /** The app's, but served at the site's root: a note to the workshop. */
  feedback: { label: compositionsCopy('suggestOrReport'), href: '/feedback/' },
  /** The site's privacy policy: accounts, sheets, Games and photos. The bot's own stays at `/bot/privacy/`. */
  privacy: { label: 'Privacy', href: '/privacy/' }
} as const

/**
 * The site's own pages in the one order every list of them keeps (the page
 * foot, the phone drawer): how to use the site, what it is, what changed, its two other
 * surfaces, how to reach us, then the policy.
 */
export const SITE_LINKS = [
  DOC_PAGES.howToUse,
  DOC_PAGES.about,
  DOC_PAGES.changelog,
  DOC_PAGES.discord,
  DOC_PAGES.api,
  DOC_PAGES.feedback,
  DOC_PAGES.privacy
]

/**
 * The one of {@link SITE_LINKS} `pathname` is on or under, the deepest where
 * two nest: the bot's two policies under `/bot/` are Discord's pages.
 */
export function siteLinkAt(pathname: string): (typeof SITE_LINKS)[number] | undefined {
  return SITE_LINKS.filter(link => pathname.startsWith(link.href.replace(/\/$/, ''))).sort(
    (a, b) => b.href.length - a.href.length
  )[0]
}

/** "Buy the game": Leyline Press's store, the Union bar's one link off the site. */
export const BUY_HREF = 'https://leyline.press/collections/salvage-union'
