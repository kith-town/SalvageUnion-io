import type { ComponentPropsWithRef, CSSProperties, ReactNode } from 'react'
import { createElement } from 'react'
import { font, fontSize, radius, space, themed, weight } from '../../design/tokens'
import { cn } from '../../lib/cn'
import { INPUT_FOCUS } from './interaction'

type RadioProps = Omit<ComponentPropsWithRef<'input'>, 'type'> & {
  /** Primary label (bold ink) — the option's name. */
  label: ReactNode
  /** Optional secondary line (muted) — a callsign, tech level, chassis, … */
  description?: ReactNode
}

/**
 * The framed choice row: a paper card with a 1.5px ink border (the same
 * paper / ink chrome `Input` wears), a native `<input>` at the left, then the
 * bold-ink label and an
 * optional muted description. Clicking anywhere on the row toggles it because
 * the whole row IS the `<label>` — native semantics, so screen readers get the
 * right role and radio groups arrow-key between options for free.
 */
const CHOICE_ROW = {
  alignItems: 'center',
  borderColor: themed.ink,
  borderRadius: radius.card,
  borderStyle: 'solid',
  cursor: 'pointer',
  display: 'flex',
  gap: space[8]
} satisfies CSSProperties

/** The native input in the form vocabulary: an ink fill. */
const CHOICE_INPUT = { accentColor: themed.ink } satisfies CSSProperties

const LABEL_TEXT = {
  color: themed.ink,
  fontFamily: font.body,
  fontSize: fontSize.body,
  fontWeight: weight.medium,
  lineHeight: 'calc(1.25 / 0.875)'
} satisfies CSSProperties

const DESCRIPTION = {
  color: themed.wkMuted,
  fontFamily: font.body,
  fontSize: fontSize.chip,
  lineHeight: 'calc(1 / 0.75)'
} satisfies CSSProperties

/**
 * Single-choice radio in the form vocabulary (sibling of `Field`/`Input`): a
 * real `<input type="radio">` inside a framed `<label>` row, so the label
 * selects it and the native round shape carries the mutually-exclusive
 * semantics (group members share a `name`; arrow keys move between them
 * natively). Same paper / 1.5px-ink chrome and focus ring as `Input`. Use for a
 * one-of-many selector dialog.
 */
export function Radio({ label, description, className, style, ...props }: RadioProps) {
  const text = (
    <>
      <span style={LABEL_TEXT}>{label}</span>
      {description != null && <span style={DESCRIPTION}>{description}</span>}
    </>
  )
  // The kit's radio (`st-radio`, native) around SU's own input and words,
  // inside SU's label, so the label stays the box its container lays out: the
  // browser groups the inputs by name, and the element's code never loads.
  // `st-radio[native]` is `display: contents` (partials/atoms-fields.css).
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the input is inside, through createElement('st-radio'), which the rule cannot see
    <label className={cn('su-choice', className)} style={CHOICE_ROW}>
      {createElement(
        'st-radio',
        { native: true },
        <input
          type="radio"
          className={INPUT_FOCUS}
          style={{ ...CHOICE_INPUT, ...style }}
          {...props}
        />,
        text
      )}
    </label>
  )
}
