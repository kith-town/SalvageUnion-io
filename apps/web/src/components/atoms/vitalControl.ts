/**
 * useVitalControl — how a live number steps, wherever it is drawn: the sheet's
 * header strip (`Strip`) and the phone's vitals block (`PhoneVitals`) share
 * it, so a vital words, clamps and writes one way (R12: one stepper).
 *
 * Writes are server-first: the replica keeps the old value until the server
 * answers, one write after another. The kit's `Stepper` draws the value last
 * ASKED for, and counts every step from it, until no write is out: however slow
 * the line, eight taps are eight steps, and the number never runs back through
 * the ones still landing. Then the store's own value shows again, the old one
 * where the write was refused. The − | + press repeats on a hold; the meter's
 * arrow keys, Home and End, and a tap on a segment (`pipClickValue`) step the
 * same way.
 */

import { Stepper } from 'kithtown/ui/stepper'
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import { useEffect, useReducer, useState } from 'react'
import { atomsCopy } from '../../messages/components-atoms'
import { onWritesSettled, writesInFlight } from '../../replica/unsaved'
import type { TrackSegmentState } from './pipRows'
import { pipClickValue, trackSegmentState } from './pipRows'
import type { ProvenanceLine } from './StatProvenance'

/** A live number's row: the shape `Strip` and `PhoneVitals` both take. */
export type PhoneVital = {
  /** The row's key, and its `data-vital`. */
  key: string
  /** The short label: `SP`, `Heat`, `TP`. */
  label: string
  /** The words in full, for assistive tech and the title: `Structure Points`. */
  name: string
  value: number
  /** The meter's length. Omitted, the row is a counter with no meter. */
  max?: number
  /** A counter's quiet note, in the meter's place: `T1+ Scrap`. */
  note?: string
  /** First 0-based segment that reads danger (Heat's redline). */
  danger?: number
  /** With it the row steps: − | +, the meter's taps and its arrow keys. */
  onChange?: (next: number) => void
  /**
   * Edit's Free Edit of the max (ruleset §2.1): the max is a button that
   * opens a field, with where it comes from and a revert once overridden.
   */
  maxEdit?: VitalMaxEdit
  /** A press the number leads to: Training Points' Learn an Ability. It takes a counter's empty meter place. */
  action?: ReactNode
  /** A press that spends the number, before its − | +: a crawler's Upgrade. The wide strip draws it. */
  spend?: ReactNode
  /** What the row says and offers once it runs out, or fills up (0 HP, full Heat). */
  limit?: VitalLimit
}

/** A row at its end: the word beside its number, and the roll that is due there. */
export type VitalLimit = {
  at: 'floor' | 'ceiling'
  word: string
  act?: { label: string; onPress: () => void }
}

/** The max's override, as `VitalGauge`'s `onMaxChange` family takes it. */
export type VitalMaxEdit = {
  onMaxChange: (next: number) => void
  /** Whether the max is overridden, and the derived value it reverts to. */
  breakdown?: { overridden?: boolean; derived?: number }
  onRevertOverride?: () => void
  /** Where the max comes from, line by line (`StatProvenance`). */
  provenance?: ProvenanceLine[]
}

export type VitalControl = {
  /** The value drawn: the one last asked for while its write is out, else the store's; clamped where it steps. */
  shown: number
  /** Ask for a value outright (a counter's typed numeral). */
  set: (next: number) => void
  /** Past its max (a read-out over capacity). */
  over: boolean
  /** The meter's segment count: its max, or the value when over it. */
  count: number
  /** Its spoken reading: "Hit Points 7 of 10". */
  summary: string
  /** Each segment's state on the track. */
  segment: (index: number) => TrackSegmentState
  /** The end the row stands at now, where it has something to say of it. */
  limit: VitalLimit | undefined
  /** Can step down / up from the latest asked value. */
  atFloor: boolean
  atCeiling: boolean
  /** Props for a − (−1) or + (+1) button: a press steps once, a hold repeats. */
  press: (delta: number) => {
    onPointerDown: () => void
    onPointerUp: () => void
    onPointerLeave: () => void
    onPointerCancel: () => void
    onClick: (event: MouseEvent) => void
  }
  /** The meter-slider's arrow keys, Home and End. */
  onKeyDown: (event: KeyboardEvent) => void
  /** A tap on a segment (`[data-pip-index]`) sets the value. */
  onMeterClick: (event: MouseEvent<HTMLElement>) => void
}

/** Hears, once, when every write on its way has landed or been refused; undefined where none is out. */
const onSettled = (heard: () => void) => (writesInFlight() ? onWritesSettled(heard) : undefined)

export function useVitalControl(vital: PhoneVital): VitalControl {
  const { name, value, max, danger, onChange } = vital
  const [, draw] = useReducer((drawn: number) => drawn + 1, 0)
  const given = {
    value,
    max: max ?? Number.POSITIVE_INFINITY,
    onChange: (next: number) => onChange?.(next)
  }
  const [stepper] = useState(() => new Stepper({ ...given, onSettled, told: draw }))
  // The freshest value and writer, also for a hold that began renders ago.
  stepper.update(given)
  // A row that leaves mid-hold or mid-write stops its timers.
  useEffect(() => () => stepper.stop(), [stepper])
  const shown = onChange ? stepper.shown : Math.max(0, value)

  const press = (delta: number) => ({
    onPointerDown: () => stepper.press(delta),
    onPointerUp: () => stepper.release(),
    onPointerLeave: () => stepper.release(),
    onPointerCancel: () => stepper.release(),
    onClick: (event: MouseEvent) => stepper.click(delta, event)
  })

  const onKeyDown = (event: KeyboardEvent) => {
    if (!onChange || max === undefined) return
    const from = stepper.shown
    const to: Record<string, number> = {
      ArrowRight: from + 1,
      ArrowUp: from + 1,
      ArrowLeft: from - 1,
      ArrowDown: from - 1,
      Home: 0,
      End: max
    }
    const next = to[event.key]
    if (next === undefined) return
    event.preventDefault()
    stepper.set(next)
  }
  const onMeterClick = (event: MouseEvent<HTMLElement>) => {
    if (!onChange || !(event.target instanceof Element)) return
    const raw = event.target.closest('[data-pip-index]')?.getAttribute('data-pip-index')
    if (raw != null) stepper.set(pipClickValue(Number(raw), stepper.shown))
  }

  const { limit } = vital
  const atLimit = limit?.at === 'floor' ? shown <= 0 : max !== undefined && shown >= max

  return {
    shown,
    limit: atLimit ? limit : undefined,
    set: next => stepper.set(next),
    over: max !== undefined && shown > max,
    count: max === undefined ? 0 : Math.max(max, shown),
    summary:
      max === undefined
        ? atomsCopy('valueOf', { name, value: shown })
        : atomsCopy('valueOfMax', { name, value: shown, max }),
    segment: index => trackSegmentState(index, shown, max ?? 0, danger),
    atFloor: stepper.atMin,
    atCeiling: stepper.atMax,
    press,
    onKeyDown,
    onMeterClick
  }
}

/** Past twelve a meter is two rows, so a segment never thins to a sliver. */
export function meterColumns(count: number): number {
  return count > 12 ? Math.ceil(count / 2) : count
}
