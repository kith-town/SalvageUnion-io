/**
 * What every document the app serves puts in its head, whichever renders it:
 * the SSG's `BaseLayout` for the reference pages, the app's shell
 * (`../shell/shell.ts`) for `/build`. One name, one set of icons, one
 * browser-chrome colour, one link-preview block (`metaTags`), which the
 * Worker also writes into the shell for a shared page (`worker/shellMeta.ts`).
 *
 * One import, itself import-free: the Vite config loads the shell, and with it
 * this module, before any `import.meta.env` exists, and the Worker bundles it.
 */

import { escapeJsonForScript } from './escapeJsonForScript'

/**
 * The site's name: every title's suffix (`pageTitle`), `og:site_name`, and the
 * name an installed app or a home-screen icon wears.
 */
export const SITE_NAME = 'SalvageUnion.io'

/**
 * The browser-chrome colour every page emits as `theme-color` unless it names
 * its own. It must equal `theme_color` in `public/site.webmanifest`, which only
 * an installed PWA reads, and theme.css's `--color-ink-deep`; `constants.test.ts`
 * holds the three together.
 */
export const THEME_COLOR = '#1b1712' // design-tokens-ignore(raw-color): --color-ink-deep, spelled as the manifest spells it

/** The Cargo "SU" mark (`bun run brand`), as each page links it. */
export const SITE_ICONS = [
  { rel: 'icon', type: 'image/svg+xml', href: '/favicons/su/favicon.svg' },
  { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicons/su/favicon-32.png' },
  { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicons/su/favicon-16.png' },
  { rel: 'apple-touch-icon', sizes: '180x180', href: '/favicons/su/favicon-180.png' }
] as const

/**
 * The same mark as the site's chrome draws it: the Union bar, the app's
 * rails and link-preview cards. A `public/` file at the site's root.
 */
export const MARK_SRC = '/logos/su-cargo-dark.svg'

/** What a page's link preview says: its description, `og:*` and `twitter:*`. */
export type PreviewMeta = {
  /** `og:title` and `twitter:title`. */
  title: string
  /** The meta description. */
  description: string
  /** `og:description` and `twitter:description`, when they differ from the description. */
  previewDescription?: string
  /** Absolute URL of the page: `og:url`. */
  url: string
  /** The page's canonical address, when the block carries it. */
  canonical?: string
  /** `og:type`; a website unless a page says otherwise. */
  type?: string
  /** `theme-color`: the browser chrome, and an unfurl's side bar. */
  themeColor: string
  /**
   * The preview's image; without one the unfurl is text. Every image the
   * site names is a 1200×630 card, an entity's art inside its own, and says so.
   */
  image?: { url: string; alt: string }
  /**
   * The page's Discord Component Embed JSON (`componentEmbedFor`): Discord
   * draws it in place of the preview. Written as data, never run.
   */
  componentEmbed?: string
}

/**
 * One element of the head, as its tag name and attributes; a script carries
 * its text too, already safe to sit inside the element.
 */
export type HeadTag =
  | { tag: 'meta' | 'link'; attrs: Record<string, string> }
  | { tag: 'script'; attrs: Record<string, string>; text: string }

const meta = (attrs: Record<string, string>): HeadTag => ({ tag: 'meta', attrs })

/** The link-preview block every document's head carries, in one order. */
export function metaTags(page: PreviewMeta): HeadTag[] {
  const preview = page.previewDescription ?? page.description
  const image = page.image
  return [
    meta({ name: 'theme-color', content: page.themeColor }),
    meta({ name: 'application-name', content: SITE_NAME }),
    meta({ name: 'apple-mobile-web-app-title', content: SITE_NAME }),
    meta({ name: 'description', content: page.description }),
    meta({ property: 'og:type', content: page.type ?? 'website' }),
    meta({ property: 'og:site_name', content: SITE_NAME }),
    meta({ property: 'og:title', content: page.title }),
    meta({ property: 'og:description', content: preview }),
    meta({ property: 'og:url', content: page.url }),
    ...(page.canonical
      ? [{ tag: 'link' as const, attrs: { rel: 'canonical', href: page.canonical } }]
      : []),
    ...(image
      ? [
          meta({ property: 'og:image', content: image.url }),
          meta({ property: 'og:image:width', content: '1200' }),
          meta({ property: 'og:image:height', content: '630' }),
          meta({ property: 'og:image:alt', content: image.alt }),
          meta({ name: 'twitter:card', content: 'summary_large_image' }),
          meta({ name: 'twitter:image', content: image.url })
        ]
      : [meta({ name: 'twitter:card', content: 'summary' })]),
    meta({ name: 'twitter:title', content: page.title }),
    meta({ name: 'twitter:description', content: preview }),
    ...(page.componentEmbed
      ? [
          {
            tag: 'script' as const,
            attrs: { id: 'discord:component-embed', type: 'application/json' },
            // Every `<` escaped, so a player-typed name cannot end the element.
            text: escapeJsonForScript(page.componentEmbed)
          }
        ]
      : [])
  ]
}

/** Text made safe for a double-quoted HTML attribute, HTML text or XML text. */
export function escapeMarkup(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Head tags as markup, one per line, for a document written as a string. */
export function renderTags(tags: readonly HeadTag[], indent = ''): string {
  return tags
    .map(head => {
      const pairs = Object.entries(head.attrs).map(
        ([key, value]) => `${key}="${escapeMarkup(value)}"`
      )
      return head.tag === 'script'
        ? `<script ${pairs.join(' ')}>${head.text}</script>`
        : `<${head.tag} ${pairs.join(' ')} />`
    })
    .join(`\n${indent}`)
}

/**
 * The markers around the shell's link-preview block, which the Worker swaps
 * for a shared page's (`worker/shellMeta.ts`).
 */
export const META_START = '<!-- app:meta:start -->'
export const META_END = '<!-- app:meta:end -->'
