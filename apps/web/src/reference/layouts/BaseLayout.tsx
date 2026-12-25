/**
 * BaseLayout — the page document every reference route renders into.
 *
 * Renders the whole `<html>` document except for the built asset tags and the
 * island-props script, which `astro/lib/document.tsx` adds to the rendered
 * string (it is the only thing that knows the built assets).
 *
 * **This file must never import `.css`.** A page's stylesheet is imported by
 * `astro/layouts/Page.astro`, the one document shell: see `astro/DESIGN.md`,
 * hard rule 1.
 */

import { breadcrumbList, speculationRules } from 'kithtown/astro/head-tags'
import type { CSSProperties, ReactNode } from 'react'
import { createElement } from 'react'
import { Footer, SkipLink } from '../../components/app'
import type { FooterFoot } from '../../components/index'
import { BreadcrumbTrail, ChapterBandTrail } from '../../components/index'
import { themed } from '../../design/tokens'
import { ACCOUNT_HINT_SCRIPT } from '../../lib/accountHintScript'
import { DEFAULT_DESCRIPTION, DEFAULT_OG_IMAGE, SITE_URL } from '../../lib/constants'
import { SITE_LINKS } from '../../lib/docPages'
import { metaTags, SITE_ICONS, THEME_COLOR } from '../../lib/documentHead'
import { escapeJsonForScript } from '../../lib/escapeJsonForScript'
import { FIRST_LOAD_SCRIPT } from '../../lib/firstLoadScript'
import { PAGE_MEASURE } from '../../lib/pageMeasure'
import { pageTitle } from '../../lib/pageTitle'
import { SCROLLBAR_SCRIPT } from '../../lib/scrollbarScript'
import { THEME_SCRIPT } from '../../lib/themeScript'
import { SITE_MANIFEST } from '../../pwa'
import { Island } from '../../runtime/Island'
import { PageJump } from '../PageJump'
import { TopNavigation } from '../TopNavigation'
import type { DocumentMeta } from '../types'

/**
 * The app's halves: single-page routes that a speculation would fetch as a
 * shell (or run signed-in), and the Worker's API and sign-in. Never speculated.
 */
const NOT_SPECULATED = ['/build', '/build/*', '/play', '/play/*', '/api/*', '/auth/*']

/**
 * Speculation Rules, browser-native and zero JS (the kit's `speculationRules`):
 * a hovered reference link is prerendered (static and edge-cached, so cheap),
 * and the same links are prefetched for browsers that prerender less. With the
 * cross-document view transition (`base.css`) the click lands on a page that
 * is already drawn. `islands.client.ts` holds a prerendered page's background
 * work until shown.
 */
const SPECULATION_RULES = JSON.stringify(speculationRules({ exclude: NOT_SPECULATED }))

/**
 * The cross-document view-transition opt-in (`base.css` has the same rule and
 * says why), inline: the browser reads the opt-in when it inserts `<body>`,
 * which can be before the linked stylesheet has arrived. A page that has not
 * opted in by then aborts the transition the previous page started, and the
 * browser logs `ViewTransition opt-in disabled` as a page error.
 */
const VIEW_TRANSITION_OPT_IN =
  '@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}'

/**
 * The page's own paint on the kit's page shell. The shell's stylesheet holds
 * the layout, on a screen only: on paper a page a sheet tall pushed a table's
 * citation onto a sheet of its own (RR6-08), and a flex column split over two
 * sheets keeps its first height, so the citation printed over the page's last
 * box. An inline `display` here would beat it.
 */
const PAGE = {
  backgroundColor: themed.wkBg,
  position: 'relative'
} satisfies CSSProperties

/** The content, on the book's page ground. */
const MAIN = {
  backgroundColor: themed.wkBg
} satisfies CSSProperties

/**
 * The kit's page shell (`st-page`) around the site's own bar, `<main>` and
 * footer: at least a screen tall, `<main>` taking the spare height. Its layout
 * is `kithtown/ui/page.css` (`styles/entry.css`), so it needs no script.
 */
const Shell = ({ children }: { children: ReactNode }) =>
  createElement('st-page', { native: true, style: PAGE, children })

export type BaseLayoutProps = {
  meta: DocumentMeta
  /** Pathname WITH a trailing slash — the canonical URL is built from it. */
  pathname: string
  children: ReactNode
  /** A book page's foot (its citation); absent → the licence row alone. */
  foot?: FooterFoot
}

export function BaseLayout({ meta, pathname, children, foot }: BaseLayoutProps) {
  const {
    title = pageTitle(),
    description = DEFAULT_DESCRIPTION,
    canonical,
    ogType = 'website',
    ogImage = DEFAULT_OG_IMAGE,
    ogImageAlt,
    ogTitle = title,
    ogDescription = description,
    themeColor = THEME_COLOR,
    structuredData,
    additionalStructuredData,
    noindex = false,
    componentEmbed,
    preloadImage,
    preloadImageSrcSet,
    preloadImageSizes,
    breadcrumbs,
    feed
  } = meta

  const canonicalUrl = canonical || new URL(pathname, SITE_URL).href
  const ogImageUrl = ogImage.startsWith('http') ? ogImage : new URL(ogImage, SITE_URL).href
  // The trail's links are this site's own pages, so root-relative: a Worker
  // Preview's trail stays on that Preview.
  const trail = breadcrumbs?.map(crumb =>
    crumb.url.startsWith(SITE_URL)
      ? { ...crumb, url: crumb.url.slice(SITE_URL.length) || '/' }
      : crumb
  )

  return (
    <html lang="en">
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        {/* Before the stylesheet: light, until the script below reads otherwise. */}
        <meta name="color-scheme" content="light" />
        <meta name="text-scale" content="scale" />
        {/* Before the stylesheet, so it waits for nothing: a reload if one of the page's own
            files fails, the light or dark look, and who is signed in. One script, since the
            CSP names each by its hash. */}
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: the build's own constant scripts
          dangerouslySetInnerHTML={{
            __html: `${FIRST_LOAD_SCRIPT}${THEME_SCRIPT}${SCROLLBAR_SCRIPT}${ACCOUNT_HINT_SCRIPT}`
          }}
        />
        <style>{VIEW_TRANSITION_OPT_IN}</style>
        <title>{title}</title>
        {/* The link-preview block every document carries (`metaTags`). Every
            OG image the site renders is 1200×630, an entity's art inside its
            card. With it,
            Discord's Component Embed: a pasted link to this page renders as
            the bot's card (`src/lib/componentEmbed.ts`). Data, never run. */}
        {metaTags({
          title: ogTitle,
          description,
          previewDescription: ogDescription,
          url: canonicalUrl,
          ...(canonical === false ? {} : { canonical: canonicalUrl }),
          type: ogType,
          themeColor,
          image: { url: ogImageUrl, alt: ogImageAlt ?? ogTitle },
          ...(componentEmbed ? { componentEmbed } : {})
        }).map(head => {
          const { attrs } = head
          const key = `${head.tag}:${attrs.name ?? attrs.property ?? attrs.rel ?? attrs.id}`
          return head.tag === 'script' ? (
            // biome-ignore lint/security/noDangerouslySetInnerHtml: the Component Embed's JSON, script-escaped by `metaTags`
            <script key={key} {...attrs} dangerouslySetInnerHTML={{ __html: head.text }} />
          ) : (
            <head.tag key={key} {...attrs} />
          )
        })}
        {SITE_ICONS.map(icon => (
          <link key={icon.href} {...icon} />
        ))}
        <link rel="manifest" href={SITE_MANIFEST} />
        {feed ? (
          <link rel="alternate" type="application/atom+xml" href={feed.href} title={feed.title} />
        ) : null}

        {noindex ? <meta name="robots" content="noindex, nofollow" /> : null}

        {/*
            `imageSrcSet`/`imageSizes` are not decoration: without them this
            preload picks a different candidate than the <img> and the page
            fetches both files. See `cardImageSizes`.
         */}
        {preloadImage ? (
          <link
            rel="preload"
            href={preloadImage}
            as="image"
            fetchPriority="high"
            imageSrcSet={preloadImageSrcSet}
            imageSizes={preloadImageSizes}
          />
        ) : null}

        {/* `escapeJsonForScript`, not bare JSON.stringify: these blocks
            interpolate entity-derived prose (itemName, the generated meta
            description, a source book's title), so a `</script` in the data
            would close this element inside <head>. Lossless — see the helper. */}
        {structuredData ? (
          <script
            type="application/ld+json"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD payload, JSON.stringify + script-escaped
            dangerouslySetInnerHTML={{
              __html: escapeJsonForScript(JSON.stringify(structuredData))
            }}
          />
        ) : null}
        {/* The trail as search reads it: absolute, unlike the links above. */}
        {breadcrumbs?.length ? (
          <script
            type="application/ld+json"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD payload, JSON.stringify + script-escaped
            dangerouslySetInnerHTML={{
              __html: escapeJsonForScript(
                JSON.stringify(
                  breadcrumbList(
                    SITE_URL,
                    breadcrumbs.map(crumb => ({ name: crumb.name, path: crumb.url }))
                  )
                )
              )
            }}
          />
        ) : null}
        {additionalStructuredData?.map(data => (
          <script
            key={JSON.stringify(data)}
            type="application/ld+json"
            // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD payload, JSON.stringify + script-escaped
            dangerouslySetInnerHTML={{ __html: escapeJsonForScript(JSON.stringify(data)) }}
          />
        ))}

        <script
          type="speculationrules"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON payload, serialized by JSON.stringify
          dangerouslySetInnerHTML={{ __html: SPECULATION_RULES }}
        />
      </head>
      <body>
        <Shell>
          {/*
            Skip link — WCAG 2.4.1. Must be the FIRST focusable thing in the
            document, so it sits above TopNavigation rather than inside it.
            Without it, a keyboard user traverses the home mark, the main nav
            and the breadcrumb nav before reaching content, on every page.
          */}
          <SkipLink />
          {/* The 404's own search stands in for the Union bar's: two fields on
              one page would both claim ⌘K. Its pathname is `/404/` though it
              is emitted as `404.html`. */}
          <TopNavigation
            breadcrumbs={trail}
            pageHasSearch={pathname === '/404/'}
            home={pathname === '/'}
            pathname={pathname}
          />
          {/* A raised Stop Sign reaches its table here too, under the bar. */}
          <Island name="StopBandIsland" client="idle" when="signed-in" />
          {/*
            `tabIndex={-1}` is what makes the skip link actually work. Following
            a fragment moves the browser's scroll position but NOT its focus
            unless the target is focusable, so without it the next Tab press
            resumes from the link — back at the top of the nav, which is the
            thing the user just asked to skip. It does not add <main> to the tab
            order; -1 means "focusable by script or fragment, not by Tab".
          */}
          <main id="main-content" tabIndex={-1} style={MAIN}>
            {/* The trail again for the page's band, which carries it on the
                title's cut-out at every width (`ChapterBandTrail`); the bar's
                trail steps aside. A trail of the page alone has no ancestors
                to show there. */}
            <ChapterBandTrail.Provider
              value={
                trail &&
                trail.length > 1 && <BreadcrumbTrail breadcrumbs={trail} placement="band" />
              }
            >
              {children}
            </ChapterBandTrail.Provider>
          </main>
          <Footer
            links={SITE_LINKS}
            poweredBySalvageUrl="/Powered_by_Salvage_Black.webp"
            // Every page's foot sits on the one page measure and wears the
            // page's leading band; a page with no citation keeps the licence
            // row alone. Its address prints with the citation, on paper alone.
            foot={{ ...foot, measure: PAGE_MEASURE, address: canonicalUrl }}
          />
        </Shell>
        {/* A long page's way back to search and its sections on a phone; the
            home is one screen tall. */}
        {pathname === '/' ? null : <PageJump />}
        {/* The page's one Peek: every Mention and Tag above carries only its
            entity's address, and this host shows it (no props, no SSR). It
            mounts on the first hover, press or focus on one. */}
        <Island name="PeekIsland" client="interaction" trigger="[data-peek]" />
      </body>
    </html>
  )
}
