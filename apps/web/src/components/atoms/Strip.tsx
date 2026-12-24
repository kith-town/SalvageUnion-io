/**
 * Strip — A Live Sheet's header strip.
 *
 * One paper row under the band: the unit's art, its live vitals, then its
 * fixed figures. Every cell reads the same way — a small caps label, a big
 * tabular numeral, a slim meter — so SP, a slot budget and a Tech Level are
 * one instrument at three weights:
 *
 *   `StripVital`  a live number (SP, EP, Heat, HP, AP): the numeral, a joined
 *                 − | + beside it where the viewer may write, and a segmented
 *                 meter in the kind's tone that is the one slider tab stop.
 *                 A vital with no `max` is a counter (Training Points).
 *   `StripFigure` a fixed figure (slots, cargo, TL, upkeep): the numeral.
 *   `StripNote`   a short line the player wrote (Motto, Quirk), written where
 *                 it is read.
 *
 * The figures and the notes stand in the vitals' own columns, so the hairline
 * between two vitals runs on down between the cells under them.
 *
 * The vitals take the same `PhoneVital` rows the phone's block takes, so a
 * sheet words and writes its numbers once (`sheetVitals.model.ts`). Built for
 * real this is `VitalGauge`'s strip rung (ruleset §2.1) and `Stat`'s figure.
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
import { FieldEditor } from './FieldEditor'
import { FOCUS_RING } from './interaction'
import { NumeralField } from './NumeralField'
import { PhoneStrip } from './PhoneStrip'
import { RuleBreakMark } from './RuleBreakMark'
import { StatMeaningContext } from './statMeaning'
import { StripPhone, StripWho, useStripSlot } from './stripSlot'
import { VitalMax } from './VitalMax'
import type { PhoneVital } from './vitalControl'
import { meterColumns, useVitalControl } from './vitalControl'

/** A caps label: the condensed face in capitals (ruleset §3.12). */
const CAPS = capsLabel({ weight: 'inherit', tracking: 'inherit' })

/**
 * A capped numeral's room, in digits: as many as its cap has, so 9 and 10 stand
 * in one box and the cap beside them holds still.
 */
const digitsOf = (max: number | undefined): CSSVarStyle | undefined =>
  max === undefined ? undefined : { '--su-digits': String(max).length }

/** The strip's art frame (`EntityPhoto`'s `frame`): a square thumbnail. */
// biome-ignore lint/style/useComponentExportOnlyModules: the strip's own frame, beside it
export const STRIP_ART = { aspectRatio: '1 / 1' } satisfies CSSProperties

/** Past this many a meter's segments would thin to slivers: it reads as one bar. */
const SOLID_PAST = 30

/**
 * A live number: label, numeral, − | +, and its meter, stepping through the
 * one control `PhoneVitals` shares (`useVitalControl`). In Edit its max is
 * `VitalMax`, a field a press away.
 */
function StripVital({ vital }: { vital: PhoneVital }) {
  const { label, name, max, note, onChange, maxEdit } = vital
  const meaning = useContext(StatMeaningContext)
  // The caption spells the stamp out (`SP`, Structure Points); one that only
  // repeats it (Heat's name is Heat) is left off, so the label reads once.
  const caption = max === undefined ? note : name
  const words = (
    <>
      {label}
      {caption !== label && <small>{caption}</small>}
    </>
  )
  const control = useVitalControl(vital)
  const { shown, count, summary, limit } = control
  const segments = Array.from({ length: count }, (_, index) => (
    <span
      // biome-ignore lint/suspicious/noArrayIndexKey: a meter's segments are its positions
      key={index}
      className="su-strip__seg"
      data-pip-index={index}
      data-state={control.segment(index)}
    />
  ))
  const solid = count > SOLID_PAST
  const meterStyle = {
    gridTemplateColumns: `repeat(${solid ? count : meterColumns(count)}, minmax(0, 1fr))` // design-tokens-ignore(item-grid): a meter's segments, a fixed track
  }
  return (
    <div
      className="su-strip__cell"
      data-vital={vital.key}
      data-counter={max === undefined ? '' : undefined}
      data-limit={limit ? '' : undefined}
    >
      {/* The label opens what the number means, where the sheet says how (r4 E21). */}
      <p className={cn('su-strip__label', CAPS)}>{meaning ? meaning(vital.key, words) : words}</p>
      <div className="su-strip__read">
        <p className={cn('su-strip__num', CAPS)} data-over={control.over ? '' : undefined}>
          {/* A live counter is typed as well as stepped (r6 E18): 6 TP is "6, Enter". */}
          <b style={digitsOf(max)}>
            {onChange && max === undefined ? (
              <NumeralField label={name} value={shown} onSet={control.set} />
            ) : (
              shown
            )}
          </b>
          {max !== undefined &&
            (maxEdit ? (
              <i>
                /<VitalMax label={label} max={max} edit={maxEdit} />
              </i>
            ) : (
              <i>/{max}</i>
            ))}
          {/* Always there where the row has an end to say, so a reader hears it come. */}
          {vital.limit && (
            <span role="status" className="su-strip__word">
              {limit?.word}
            </span>
          )}
        </p>
        {vital.spend && (
          <span className="su-strip__spend" data-print="hide">
            {vital.spend}
          </span>
        )}
        {onChange && (
          <span className="su-strip__stepper">
            <button
              type="button"
              aria-label={atomsCopy('decrease2', { label: name })}
              aria-disabled={control.atFloor || undefined}
              className={FOCUS_RING}
              {...control.press(-1)}
            >
              <Minus aria-hidden="true" size={tokens.iconSize.compact} />
            </button>
            <button
              type="button"
              aria-label={atomsCopy('increase2', { label: name })}
              aria-disabled={control.atCeiling || undefined}
              className={FOCUS_RING}
              {...control.press(1)}
            >
              <Plus aria-hidden="true" size={tokens.iconSize.compact} />
            </button>
          </span>
        )}
      </div>
      {vital.action ? (
        <span className="su-strip__acts su-strip__lead">{vital.action}</span>
      ) : max === undefined ? (
        // A counter has no meter: its place is kept, so its numeral sits on
        // the line its neighbours' do.
        <div className="su-strip__meter" aria-hidden="true" style={{ visibility: 'hidden' }}>
          <span className="su-strip__seg" />
        </div>
      ) : onChange ? (
        <div
          role="slider"
          tabIndex={0}
          aria-label={name}
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={shown}
          aria-valuetext={summary}
          className={cn('su-strip__meter', FOCUS_RING)}
          data-rows={count > 12 && !solid ? 2 : 1}
          data-solid={solid ? '' : undefined}
          data-live=""
          style={meterStyle}
          onKeyDown={control.onKeyDown}
          onClick={control.onMeterClick}
        >
          {segments}
        </div>
      ) : (
        <div
          role="img"
          aria-label={summary}
          className="su-strip__meter"
          data-rows={count > 12 && !solid ? 2 : 1}
          data-solid={solid ? '' : undefined}
          style={meterStyle}
        >
          {segments}
        </div>
      )}
      {limit?.act && (
        <Button size="full" className="su-strip__due" data-print="hide" onClick={limit.act.onPress}>
          {limit.act.label}
        </Button>
      )}
    </div>
  )
}

export type StripFigureProps = {
  /** The short label: `SYS`, `Cargo`, `TL`. */
  label: string
  /** Its words in full, for the hover and assistive tech. */
  name: string
  value: number | string
  max?: number
  /** A quiet word after the numeral: `T1+ Scrap`. */
  unit?: string
  /** The reading is over its cap: it wears the one rule-breaking mark (R71). */
  over?: boolean
  /** The stat's key, where its label opens what it means (`inventory`, r4 E21). */
  statKey?: string
  /** What acts on it, in its box: a crawler's Pay Upkeep. */
  action?: ReactNode
}

/** A fixed figure: its label, the numeral, and what acts on it. */
export function StripFigure({
  label,
  name,
  value,
  max,
  unit,
  over,
  statKey,
  action
}: StripFigureProps) {
  const meaning = useContext(StatMeaningContext)
  const numeric = typeof value === 'number' ? value : Number(value)
  return (
    <div className="su-strip__cell su-strip__cell--figure" title={name}>
      <dt className={cn('su-strip__label', CAPS)}>
        {meaning && statKey ? meaning(statKey, label) : label}
      </dt>
      {action && <dd className="su-strip__acts">{action}</dd>}
      <dd className="su-strip__value">
        <span className={cn('su-strip__num', CAPS)} data-over={over ? '' : undefined}>
          <b style={numeric >= 0 ? digitsOf(max) : undefined}>{value}</b>
          {max !== undefined && <i>/{max}</i>}
          {unit && <small>{unit}</small>}
        </span>
        {over && <RuleBreakMark />}
      </dd>
    </div>
  )
}

/**
 * A short line the player wrote, in a cell of its own. With `onSave` the words
 * are their own field, outlined where they stand, so Edit is no taller.
 */
export function StripNote({
  label,
  action,
  value,
  onSave,
  placeholder = '—',
  wide = false
}: {
  label: string
  /** Beside the label: a trait's once-a-Downtime Use. */
  action?: ReactNode
  /** The words; with `onSave`, a string. */
  value: ReactNode
  onSave?: ((next: string) => void) | undefined
  placeholder?: string
  /** Takes the row (a Quirk). */
  wide?: boolean
}) {
  return (
    <div
      className="su-strip__cell su-strip__cell--note"
      data-wide={wide ? '' : undefined}
      data-write={onSave ? '' : undefined}
    >
      <dt className={cn('su-strip__label', CAPS)}>{label}</dt>
      {action && <dd className="su-strip__acts">{action}</dd>}
      <dd className="su-strip__words">
        {onSave ? (
          <FieldEditor
            value={typeof value === 'string' ? value : ''}
            onSave={onSave}
            multiline
            placeholder={placeholder}
            ariaLabel={atomsCopy('edit', { lowerCase: label.toLowerCase() })}
            className="su-write-here"
            inPlace
            startEditing={false}
            maxLength={undefined}
          />
        ) : (
          value
        )}
      </dd>
    </div>
  )
}

/** A row of the strip at the board's whole width (a crawler's Scrap pool). */
export function StripRow({
  label,
  action,
  children
}: {
  label: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="su-strip__cell su-strip__cell--row">
      <p className={cn('su-strip__label', CAPS)}>{label}</p>
      {action && <span className="su-strip__acts">{action}</span>}
      {children}
    </div>
  )
}

/**
 * The masthead: the unit's face, its live numbers and what it is played by, in
 * one paper block under the band. It is one thing on every tab of a sheet, in
 * Read and in Edit, and keeps its height through all of them.
 *
 *   art    the portrait or chassis drawing at a size that reads as a face.
 *   board  the live vitals, numerals at the chapter rung over chunky segments;
 *          under them, in their columns, the figures and short lines; then any
 *          row at the board's width, and the marks a player must see.
 *   who    what it is built as, beside the art, on a Live Sheet (`StripWho`).
 *   aside  what it does by nature: a mech's chassis abilities, a crawler's type
 *          ability; a pilot's About.
 *
 * On a sheet of one column (`StripPhone`) it is `PhoneStrip`.
 */
export function Strip(props: StripProps) {
  const { actions: _, ...whole } = props
  return useContext(StripPhone) === null ? <WholeStrip {...whole} /> : <PhoneStrip {...props} />
}

type StripProps = {
  /** Names the strip: "Mazona vitals". */
  label: string
  art?: ReactNode
  vitals: readonly PhoneVital[]
  /** `StripFigure`s and `StripNote`s, one a column under the vitals. */
  cells?: ReactNode
  /** `StripRow`s, under the cells. */
  row?: ReactNode
  /** Conditions and injuries, as marks. */
  foot?: ReactNode
  aside?: ReactNode
  /** What it can do, as rows (`PhoneActions`): in one column alone. */
  actions?: ReactNode
}

function WholeStrip({ label, art, vitals, cells, row, foot, aside }: Omit<StripProps, 'actions'>) {
  // On a Live Sheet the strip is the shared layout's stats row (`LiveSheet`).
  const slot = useStripSlot()
  const who = useContext(StripWho)
  const columns: CSSVarStyle = { '--su-cols': Math.max(1, vitals.length) }
  const strip = (
    <div className="su-dash-top" data-print-keep="">
      {/* biome-ignore lint/a11y/useSemanticElements: a labelled group, not a landmark */}
      <div role="group" aria-label={label} className="su-mast" data-aside={aside ? '' : undefined}>
        {art && <div className="su-mast__art">{art}</div>}
        {who && <div className="su-mast__who">{who}</div>}
        <div className="su-mast__board" style={columns as CSSProperties}>
          {vitals.length > 0 && (
            <div className="su-strip__vitals">
              {vitals.map(vital => (
                <StripVital key={vital.key} vital={vital} />
              ))}
            </div>
          )}
          {cells && <dl className="su-strip__cells">{cells}</dl>}
          {row}
          {foot && <div className="su-strip__foot">{foot}</div>}
        </div>
        {aside && <div className="su-mast__aside">{aside}</div>}
      </div>
    </div>
  )
  return slot ? createPortal(strip, slot) : strip
}
