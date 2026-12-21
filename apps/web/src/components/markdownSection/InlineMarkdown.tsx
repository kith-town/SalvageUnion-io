import { Fragment } from 'react'
import { weight } from '../../design/tokens'
import { InlineRef } from '../atoms/InlineRef'
import type { InlineNode } from './parseMarkdownSection'
import { parseInline } from './parseMarkdownSection'

/** Pair each run with its start offset in the text — a stable React key. */
function withOffsets(nodes: InlineNode[]): Array<{ node: InlineNode; offset: number }> {
  let offset = 0
  return nodes.map(node => {
    const at = offset
    offset += node.text.length
    return { node, offset: at }
  })
}

/**
 * The maker's own site is the one outside link that should know where its
 * reader came from: `noreferrer` hides this site from its analytics. Every
 * other outside link keeps it.
 */
const MAKER_SITE = /^https:\/\/alxjrvs\.com(\/|$)/

type InlineMarkdownProps = {
  /** A single line of prose; `[label](href)` links are interpreted. */
  text: string
}

/**
 * The inline half of the shared markdown contract: split `text` into plain runs
 * and `[label](href)` links (via {@link parseInline}) and render each, links as
 * new-tab anchors. Bold, italics and lists stay literal — the one inline form
 * both markdown surfaces interpret is links.
 *
 * Shared by {@link MarkdownSection} (repo-root prose) and `Changelog` (squash
 * titles) so a PR reference like `([#518](…))` renders as a link on both, from
 * one rendering path rather than two hand-kept copies.
 */
export function InlineMarkdown({ text }: InlineMarkdownProps) {
  return (
    <>
      {/* Keyed by running offset: two runs in one line can hold the same text,
          and `key={node.text}` would collide on those. */}
      {withOffsets(parseInline(text)).map(({ node, offset }) =>
        node.href ? (
          // The one link look both markdown surfaces render: an InlineRef, the
          // only thing besides Button that may paint rust (ruleset §3.1).
          <InlineRef
            key={`${offset}-${node.text}`}
            href={node.href}
            target="_blank"
            rel={MAKER_SITE.test(node.href) ? 'noopener author' : 'noopener noreferrer'}
            style={{ fontWeight: weight.semibold }}
          >
            {node.text}
          </InlineRef>
        ) : (
          <Fragment key={`${offset}-${node.text}`}>{node.text}</Fragment>
        )
      )}
    </>
  )
}
