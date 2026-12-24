import type { CSSProperties, ReactNode } from 'react'
import { useContext, useId, useState } from 'react'
import type { BookCite } from 'salvageunion-reference'
import { formatCite } from 'salvageunion-reference'
import {
  Box,
  Button,
  EntityCardIdentityFooter,
  Eyebrow,
  InlineRef,
  tokens
} from '../../components/index'
import { cn } from '../../lib/cn'
import { buildWizardCopy } from '../../messages/build-wizard'
import { WizTaughtContext } from './wizTaught.model'

/** Per-step rule metadata carried by each wizard's step table. */
export type StepRule = {
  /** 1–3 sentences of paraphrased rule text (or the step's description). */
  rule: ReactNode
  /** Where the rule is printed, as `{ source, page }`; `formatCite` prints the footer. */
  cite?: BookCite
}

type RuleBriefProps = StepRule & {
  className?: string
  /**
   * A wizard step's brief: on a phone a long rule shows its first two lines
   * and a `Read the rule` toggle, so the step's picks start on the first
   * screen. The cite always shows. Once the wizard has taught (a finished
   * build of the player's own, `WizTaughtContext`), a long rule waits behind a
   * small link (`about`) at every width, opening in place (r7 F10).
   */
  fold?: boolean
  /** What the rule is about, in a word or two: the link that opens it once taught ("About callsigns"). */
  about?: string
  /**
   * What the rule asks for, over it in the same frame (a
   * field with its Roll). The step's part is then one box: the ask, the
   * book's words under it, the cite on the foot.
   */
  children?: ReactNode
}

/** A rule shorter than this fits two phone lines: nothing to fold. */
const FOLD_FROM = 120

/** The cite and the fold's toggle on one line. */
const footStyle = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[8],
  justifyContent: 'space-between'
} satisfies CSSProperties

const ruleStyle = {
  color: tokens.themed.ink,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.body,
  lineHeight: 1.625,
  margin: 0,
  maxWidth: '70ch' // the brief's own width follows it (`.su-wiz-rule-brief`)
} satisfies CSSProperties

/** The cite under the rule: plain text, as every foot cites (E9). */
const citeStyle = { margin: 0 } satisfies CSSProperties

/**
 * RuleBrief — the rule a wizard step (or a blocked Play action) answers
 * to: an untitled `Box` inside the step's own untitled frame, the rule text on
 * its paper and its citation under it. The step's title names the section; the
 * box carries no title of its own, only the
 * landmark's name for a screen reader.
 */
export function RuleBrief({
  rule,
  cite,
  className,
  fold = false,
  about,
  children
}: RuleBriefProps) {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const taught = useContext(WizTaughtContext)
  const ruleId = useId()
  const folds = fold && typeof rule === 'string' && rule.length > FOLD_FROM
  // Taught: the rule waits behind one line, its ask (a field) still in reach.
  if (folds && taught && !shown) {
    const toggle = (
      <InlineRef className="su-wiz-about" aria-expanded={false} onOpen={() => setShown(true)}>
        {buildWizardCopy('about', { topic: about ?? '' })}
      </InlineRef>
    )
    if (!children) return <div className={className}>{toggle}</div>
    return (
      <Box
        as="section"
        label={buildWizardCopy('theRule')}
        className={className}
        body="flush"
        frameColor="var(--tone)"
      >
        <div className="su-wiz-rule-brief__ask">{children}</div>
        <div className="su-wiz-rule-brief__text su-wiz-rule-brief__text--under">{toggle}</div>
      </Box>
    )
  }
  // A wizard step's brief (`fold`) wears the site's
  // cite-foot cut-out, the card's own foot in the kind's band paint.
  if (fold) {
    return (
      <Box
        as="section"
        // Named by its cite too: a step with two briefs has two regions.
        label={
          cite
            ? buildWizardCopy('theRuleAt', { cite: formatCite(cite) })
            : buildWizardCopy('theRule')
        }
        className={className}
        body="flush"
        frameColor="var(--tone)"
      >
        {children && <div className="su-wiz-rule-brief__ask">{children}</div>}
        <div
          className={cn('su-wiz-rule-brief__text', children && 'su-wiz-rule-brief__text--under')}
        >
          <p id={ruleId} className={cn(folds && !open && 'su-wiz-rule--folded')} style={ruleStyle}>
            {rule}
          </p>
          {folds && (
            <div>
              <Button
                size="mini"
                className="su-wiz-rule-toggle"
                aria-expanded={open}
                aria-controls={ruleId}
                onClick={() => setOpen(was => !was)}
              >
                {buildWizardCopy(open ? 'foldTheRule' : 'readTheRule')}
              </Button>
            </div>
          )}
        </div>
        {cite && (
          <div className="su-wiz-rule-brief__foot">
            <EntityCardIdentityFooter
              provenance={undefined}
              size="compact"
              band={{ onBand: 'ink', bandColor: 'var(--tone)' }}
              credit={formatCite(cite)}
            />
          </div>
        )}
      </Box>
    )
  }
  return (
    <Box as="section" label={buildWizardCopy('theRule')} className={className}>
      <p id={ruleId} className={cn(folds && !open && 'su-wiz-rule--folded')} style={ruleStyle}>
        {rule}
      </p>
      {(cite || folds) && (
        <div style={footStyle}>
          {cite && (
            <Eyebrow as="p" tone="muted" style={citeStyle}>
              {formatCite(cite)}
            </Eyebrow>
          )}
          {folds && (
            <Button
              size="mini"
              className="su-wiz-rule-toggle"
              aria-expanded={open}
              aria-controls={ruleId}
              onClick={() => setOpen(was => !was)}
            >
              {buildWizardCopy(open ? 'foldTheRule' : 'readTheRule')}
            </Button>
          )}
        </div>
      )}
    </Box>
  )
}
