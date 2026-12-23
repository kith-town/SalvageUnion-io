import type { ReactNode } from 'react'
import { componentsCopy } from '../messages/components'
import { MarkdownSection } from './app'
import { RowSection } from './index'

type ColophonProps = {
  /** Raw markdown of the shared bio, alxjrvs/about's `about.md` via the kit's `loadAbout`. */
  aboutMarkdown: string
  /** Raw contents of the repo-root `LLM_STATEMENT.md`. */
  llmMarkdown: string
  /** Raw contents of the repo-root `SPECIAL_THANKS.md`. Same contract as `aboutMarkdown`. */
  specialThanksMarkdown: string
  /** The Ko-fi button: an island on the page. */
  support: ReactNode
}

/**
 * Colophon — who made this, how, and how to support it, on the About page
 * both tools share: the author's bio, the support section with its Ko-fi
 * button, the special thanks and the LLM statement, a row each. None of the
 * prose lives here — all three are repo-root markdown documents passed in raw
 * (see `MarkdownSection`).
 *
 * It renders statically; only the Ko-fi button (`support`, the page's
 * `KofiIsland`) needs client JS.
 */
export function Colophon({
  aboutMarkdown,
  llmMarkdown,
  specialThanksMarkdown,
  support
}: ColophonProps) {
  return (
    <>
      <MarkdownSection markdown={aboutMarkdown} />
      <RowSection title={componentsCopy('supportTheProject')}>{support}</RowSection>
      <MarkdownSection markdown={specialThanksMarkdown} />
      <MarkdownSection markdown={llmMarkdown} />
    </>
  )
}
