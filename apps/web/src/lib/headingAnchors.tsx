/**
 * Section permalinks: every `<h2>` and `<h3>` a page renders gets a stable
 * `id`, and a quiet copy-link control at its end.
 *
 * One pass over the rendered body (`astro/lib/document.tsx`), so every page, every
 * component's heading and the changelog's days are covered by one rule rather
 * than each heading remembering its own. An `id` a heading already carries
 * (`tree-hacking`) is kept; any other is its text as a slug (`hacking-kit`,
 * a changelog day `2026-12-09`), suffixed `-2`, `-3` where the page already
 * holds it, so the same page always gives the same ids.
 *
 * The control is a link to the heading's own hash, so it works with no
 * script: the client entry (`watchSharePage`) copies the section's address
 * instead, its Link glyph swapping to the Check for a moment, said aloud by
 * the polite status after it (chrome K5). The stylesheet shows it only on
 * the heading's hover or its own focus (`.su-permalink`, K18). A heading
 * that is, or holds, a link or a button gets the `id` alone: a link inside a
 * link is no link, and a hidden heading gets nothing a reader could press.
 */

import { Check, Link } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { nameToSlug } from 'salvageunion-reference'
import { iconSize } from '../design/tokens'
import { referenceCopy } from '../messages/reference'
import { SHARE_PAGE_ATTRIBUTE } from './sharePage'

const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g
const ID = /\sid="([^"]*)"/
const HEADINGS: ReadonlySet<string> = new Set(['h2', 'h3'])
const INTERACTIVE: ReadonlySet<string> = new Set(['a', 'button'])
/** A heading drawn for a screen reader alone, or hidden: no control to press. */
const HIDDEN = /su-sr-only|\shidden(?:=|\s|$)|aria-hidden="true"/

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': '’',
  '&#39;': '’',
  '&nbsp;': ' '
}

/** A heading's text, as a reader sees it, from its markup. */
function textOf(markup: string): string {
  let text = markup
  for (let before = ''; before !== text; ) {
    before = text
    text = text.replace(/<[^>]*>/g, '')
  }
  return text
    .replace(/&(?:amp|lt|gt|quot|nbsp|#x27|#39);/g, entity => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim()
}

/** The control a heading ends with, and its polite status. */
function permalink(id: string, name: string): string {
  return renderToStaticMarkup(
    <>
      <a
        className="su-permalink su-focus-ring"
        href={`#${id}`}
        {...{ [SHARE_PAGE_ATTRIBUTE]: '' }}
        aria-label={referenceCopy('copySectionLink', { name })}
      >
        <Link aria-hidden="true" size={iconSize.mini} className="su-permalink__rest" />
        <Check aria-hidden="true" size={iconSize.mini} className="su-permalink__done" />
      </a>
      <span role="status" className="su-sr-only" />
    </>
  )
}

type Open = { start: number; tag: string; attrs: string; bare: boolean; interactive: boolean }

/** `body` with every `<h2>` and `<h3>` given an `id` and, where it can hold one, its permalink. */
export function anchorHeadings(body: string): string {
  const taken = new Set([...body.matchAll(/\sid="([^"]*)"/g)].map(match => match[1]))
  const unique = (slug: string) => {
    let id = slug
    for (let n = 2; taken.has(id); n++) id = `${slug}-${n}`
    taken.add(id)
    return id
  }
  let out = ''
  let last = 0
  let linkDepth = 0
  let open: Open | null = null
  for (const match of body.matchAll(TAG)) {
    const [whole, close, name = '', attrs = ''] = match
    const tag = name.toLowerCase()
    const index = match.index ?? 0
    if (INTERACTIVE.has(tag)) {
      if (open && !close) open.interactive = true
      if (tag === 'a') linkDepth = Math.max(0, linkDepth + (close ? -1 : 1))
    }
    if (!HEADINGS.has(tag)) continue
    if (!close) {
      open = {
        start: index,
        tag,
        attrs,
        bare: linkDepth === 0 && !HIDDEN.test(attrs),
        interactive: false
      }
      continue
    }
    if (open?.tag !== tag) continue
    const openTagEnd = open.start + `<${tag}${open.attrs}>`.length
    const inner = body.slice(openTagEnd, index)
    const text = textOf(inner)
    const existing = ID.exec(open.attrs)?.[1]
    const id = existing ?? (nameToSlug(text) ? unique(nameToSlug(text)) : undefined)
    if (id) {
      const control = open.bare && !open.interactive && text ? permalink(id, text) : ''
      // A heading with its control is named by its own words alone, never the control's label.
      const named = control ? ` aria-labelledby="${id}-name"` : ''
      const openTag = existing
        ? `<${tag}${named}${open.attrs}>`
        : `<${tag} id="${id}"${named}${open.attrs}>`
      const words = control ? `<span id="${id}-name">${inner}</span>` : inner
      out += `${body.slice(last, open.start)}${openTag}${words}${control}${whole}`
      last = index + whole.length
    }
    open = null
  }
  return out + body.slice(last)
}
