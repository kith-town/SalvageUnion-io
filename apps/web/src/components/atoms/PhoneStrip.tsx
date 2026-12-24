/**
 * PhoneStrip — a Live Sheet's header strip in one column (`Strip`, `StripPhone`):
 * the live numbers in one row of counters under the tabs, which stays there as
 * the page scrolls, then the rest as lines on the page: the marks and short
 * lines (`cells`, `row`, `foot`), what it can do (`actions`), and its nature
 * (`aside`).
 */

import { Minus, Plus } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { useContext } from 'react'
import { createPortal } from 'react-dom'
import * as tokens from '../../design/tokens'
import { cn } from '../../lib/cn'
import { atomsCopy } from '../../messages/components-atoms'
import type { CSSVarStyle } from '../../styles/cssVars'
import { Button } from './Button'
import { capsLabel } from './capsLabel'
import { FOCUS_RING } from './interaction'
import { NumeralField } from './NumeralField'
import { StatMeaningContext } from './statMeaning'
import { StripPhone, StripWho, useStripSlot } from './stripSlot'
import { VitalMax } from './VitalMax'
import type { PhoneVital, VitalLimit } from './vitalControl'
import { useVitalControl } from './vitalControl'

const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

/** The word a number at its end says, and the roll that is due there. */
function AtLimit({ vital, limit }: { vital: PhoneVital; limit: VitalLimit | undefined }) {
  return (
    <div className="su-counters__limit" data-vital={vital.key} data-on={limit ? '' : undefined}>
      <span role="status">
        {limit && atomsCopy('valueIs', { name: vital.name, value: limit.word })}
      </span>
      {limit?.act && (
        <Button size="full" className="su-counters__due" onClick={limit.act.onPress}>
          {limit.act.label}
        </Button>
      )}
    </div>
  )
}

/** One live number: −, its label over its value, +. */
function Counter({ vital }: { vital: PhoneVital }) {
  const { label, name, max, onChange } = vital
  const meaning = useContext(StatMeaningContext)
  const control = useVitalControl(vital)
  const { shown, summary, limit } = control
  const step = (delta: 1 | -1) => {
    const Glyph = delta < 0 ? Minus : Plus
    return (
      <button
        type="button"
        aria-label={atomsCopy(delta < 0 ? 'decrease2' : 'increase2', { label: name })}
        aria-disabled={(delta < 0 ? control.atFloor : control.atCeiling) || undefined}
        className={FOCUS_RING}
        {...control.press(delta)}
      >
        <Glyph aria-hidden="true" size={tokens.iconSize.compact} />
      </button>
    )
  }
  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: a labelled group, not a form's fieldset */}
      <div
        role="group"
        aria-label={summary}
        className="su-counter"
        data-vital={vital.key}
        data-limit={limit ? '' : undefined}
      >
        {onChange && step(-1)}
        <div className="su-counter__read">
          <span className="su-counter__label">{meaning ? meaning(vital.key, label) : label}</span>
          <span className="su-counter__value" data-over={control.over ? '' : undefined}>
            {onChange && max === undefined ? (
              <NumeralField label={name} value={shown} onSet={control.set} />
            ) : (
              shown
            )}
            {max !== undefined && `/${max}`}
          </span>
        </div>
        {onChange && step(1)}
      </div>
      {vital.limit && <AtLimit vital={vital} limit={limit} />}
    </>
  )
}

export function PhoneStrip({
  label,
  art,
  vitals,
  cells,
  row,
  foot,
  actions,
  aside
}: {
  label: string
  /** Its picture, on a sheet with no Story tab to hold it. */
  art?: ReactNode
  vitals: readonly PhoneVital[]
  cells?: ReactNode
  row?: ReactNode
  foot?: ReactNode
  actions?: ReactNode
  aside?: ReactNode
}) {
  const slot = useStripSlot()
  const who = useContext(StripWho)
  const marks = useContext(StripPhone) === 'marks'
  const columns: CSSVarStyle = { '--su-cols': Math.max(1, vitals.length) }
  const counters = vitals.length > 0 && (
    // biome-ignore lint/a11y/useSemanticElements: a labelled group, not a landmark
    <div
      role="group"
      aria-label={label}
      className="su-counters"
      data-print="hide"
      style={columns as CSSProperties}
    >
      {vitals.map(vital => (
        <Counter key={vital.key} vital={vital} />
      ))}
    </div>
  )
  const leads = vitals.filter(vital => vital.action && vital.value > 0)
  return (
    <>
      {slot ? createPortal(counters, slot) : counters}
      {marks && (
        <>
          <div className="su-marks">
            {art && <div className="su-marks__art">{art}</div>}
            {who && <div className="su-marks__who">{who}</div>}
            {leads.map(vital => (
              <div key={vital.key} className="su-marks__line">
                <span className={cn('su-strip__label', CAPS)}>{vital.name}</span>
                <span className="su-marks__value">{vital.value}</span>
                {vital.action}
              </div>
            ))}
            {vitals.map(
              ({ key, label: short, name, max, maxEdit }) =>
                max !== undefined &&
                maxEdit && (
                  <div key={key} className="su-marks__line">
                    <span className={cn('su-strip__label', CAPS)}>
                      {atomsCopy('maxOfNamed', { name })}
                    </span>
                    <span className="su-marks__max">
                      <VitalMax label={short} max={max} edit={maxEdit} />
                    </span>
                  </div>
                )
            )}
            {cells && <dl className="su-marks__cells">{cells}</dl>}
            {row}
            {foot && <div className="su-marks__line su-marks__foot">{foot}</div>}
          </div>
          {actions}
          {aside && <div className="su-marks__aside">{aside}</div>}
        </>
      )}
    </>
  )
}
