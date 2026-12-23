/**
 * WizSteps: a builder's steps down its side half (Jrvs, Dec 23: "steps should
 * be on the left side"), each with what was picked on it, so the list is also
 * the build so far. A step already reached is a way there. On a phone it is the
 * step said in words over a track of numbered notches, above the page.
 */

import { Check } from 'lucide-react'
import { TrackStep } from '../../components/app'
import { capsLabel, tokens } from '../../components/index'
import { cn } from '../../lib/cn'
import { buildWizardCopy } from '../../messages/build-wizard'

const LINE = capsLabel({ size: 'caption', tracking: 'snug' })

export type WizStepsProps = {
  /** The steps' names, in order. */
  steps: readonly string[]
  active: number
  /** The furthest step reached: every step up to it is a way there. */
  reached: number
  onStepClick?: ((index: number) => void) | undefined
  /** Passed steps still empty: left open and unticked (r8 E10). */
  unfilled?: readonly number[] | undefined
  /** What each step holds so far, in a few words; nothing where nothing is picked. */
  picks?: readonly (string | undefined)[] | undefined
}

export function WizSteps({
  steps,
  active,
  reached,
  onStepClick,
  unfilled = [],
  picks = []
}: WizStepsProps) {
  return (
    <div className="su-wiz-rail" data-print="hide">
      {/* The h1 reads the same count to a screen reader. */}
      <p aria-hidden="true" className={cn('su-wiz-rail-line', LINE)}>
        {buildWizardCopy('stepOf', { value: active + 1, count: steps.length })} {steps[active]}
      </p>
      <nav aria-label={buildWizardCopy('steps')} className="su-wiz-rail-nav">
        {steps.map((label, index) => {
          const here = index === active
          const done = index < active && !unfilled.includes(index)
          const open = onStepClick !== undefined && !here && index <= reached
          const pick = picks[index]
          return (
            <TrackStep
              key={label}
              disabled={!open && !here}
              aria-current={here ? 'step' : undefined}
              onClick={open ? () => onStepClick(index) : undefined}
              className="su-wiz-rail-step"
              data-done={done || undefined}
            >
              <span aria-hidden="true" className="su-wiz-rail-tab">
                {done ? <Check size={tokens.iconSize.full} /> : index + 1}
              </span>
              <span className="su-wiz-rail-words">
                <span className="su-wiz-rail-label">{label}</span>
                {pick && (
                  <>
                    <span className="su-sr-only">, </span>
                    <span className="su-wiz-rail-pick">{pick}</span>
                  </>
                )}
              </span>
            </TrackStep>
          )
        })}
      </nav>
    </div>
  )
}
