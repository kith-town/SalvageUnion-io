import { libCopy } from '../messages/lib'
import { SITE_NAME } from './documentHead'
import { pageTitle } from './pageTitle'
import { originOf } from './site'

/**
 * Where this build is served, and every absolute link to a page of it:
 * production's origin (`site.ts`), or a Worker Preview's, which
 * `tools/workers-builds.ts` passes as `VITE_SITE_ORIGIN` (the dev server sets its
 * own, `astro.config.ts`). Canonicals, `og:` tags, the
 * Discord Component Embed, structured data, the sitemap and llms.txt all follow
 * it, so a Preview names only itself. A Preview answers `noindex`, so its
 * canonicals are never indexed.
 */
export const SITE_URL = originOf(import.meta.env.VITE_SITE_ORIGIN)

/** The site's description: the home page's, and any page's that sets none. */
export const DEFAULT_DESCRIPTION = libCopy('defaultDescription')

/** The site in structured data: the home page's WebSite, and what every other page is part of. */
export const WEBSITE = { '@type': 'WebSite', name: SITE_NAME, url: `${SITE_URL}/` } as const

/** The game's publisher in structured data: the books' author, the listings' creator. */
export const PUBLISHER = { '@type': 'Organization', name: libCopy('leylinePress') } as const

/** Every trail's first crumb: the SRD's home page. */
export const SRD_CRUMB = { name: 'Reference', url: `${SITE_URL}/reference/` } as const

/**
 * The SalvageUnion.io Discord bot's install link. The client id is public by design —
 * it appears in every Discord invite URL; the bot authenticates with its
 * token, never this id. It asks to see channels
 * and send messages (1024 + 2048), which posting to a bound channel takes.
 */
export const DISCORD_INSTALL_URL =
  'https://discord.com/oauth2/authorize?client_id=1442878052823470172&scope=bot%20applications.commands&permissions=3072'

/**
 * The same bot added by one person to their own apps (Discord's user install):
 * `/su` then works in any server, DM or group DM, the bot added there or not.
 */
export const DISCORD_USER_INSTALL_URL =
  'https://discord.com/oauth2/authorize?client_id=1442878052823470172&scope=applications.commands&integration_type=1'

/** Default OG image path — the 1200×630 branded card. */
export const DEFAULT_OG_IMAGE = '/og-image.png'

/** Search results cut a title at about this many characters. */
export const TITLE_MAX = 65

/**
 * An entity page's title: `Name · Kind · SalvageUnion.io` (`pageTitle`),
 * shedding the kind and then the suffix when that runs past {@link TITLE_MAX},
 * so a long name (most are roll tables) reads whole in search results instead
 * of being cut.
 */
export function entityTitle(name: string, kind: string): string {
  const full = pageTitle(`${name} · ${kind}`)
  if (full.length <= TITLE_MAX) return full
  const named = pageTitle(name)
  return named.length <= TITLE_MAX ? named : name
}

/** The words a title leaves in lower case, but its first. */
const TITLE_SMALL_WORDS = new Set(['a', 'an', 'and', 'of', 'or', 'the', 'to', 'in', 'on'])

/**
 * A glossary term's name as a title prints it. The data keeps keywords and
 * traits in sentence case ("Weapons system"); the book prints its terms
 * capitalised, and so does a browser tab: "Weapons System · Keyword". Any
 * other kind's name is its own.
 */
export function titleName(schemaId: string, name: string): string {
  if (schemaId !== 'keywords' && schemaId !== 'traits') return name
  return name.replace(/(^|[\s(])([a-z][a-z]*)/g, (whole, lead: string, word: string) =>
    lead !== '' && TITLE_SMALL_WORDS.has(word)
      ? whole
      : `${lead}${word.charAt(0).toUpperCase()}${word.slice(1)}`
  )
}

/** Meta descriptions are cut to this, ellipsis included: about what a search snippet shows. */
export const META_DESCRIPTION_MAX = 155
