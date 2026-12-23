import { themed } from '../../design/tokens'
import { cn } from '../../lib/cn'
import { FOCUS_RING } from './interaction'
import { C_MAX_LIVE, C_VALUE, C_VALUE_LIVE } from './vitalGaugeCompact'

/**
 * A compact `VitalGauge`'s value, "7/10": a read-out, or with `onPress` a
 * button (Play's "change by an amount": the press asks the caller for an
 * amount, which the caller writes through the gauge's `onChange`). A live
 * gauge's is `large`: the number at 22px, its max small beside it.
 */
export function VitalGaugeValue({
  shown,
  max,
  large,
  name,
  onPress
}: {
  shown: number
  max: number
  large: boolean
  /** The button's accessible name: what pressing it changes, and the value now. */
  name: string
  onPress?: (() => void) | undefined
}) {
  const style = {
    ...(large ? C_VALUE_LIVE : C_VALUE),
    color: shown > max ? themed.badInk : themed.ink
  }
  const text = (
    <>
      {shown}
      {large ? <span style={C_MAX_LIVE}>/{max}</span> : `/${max}`}
    </>
  )
  if (onPress === undefined) return <span style={style}>{text}</span>
  return (
    <button
      type="button"
      className={cn('su-vital-gauge__value-button', FOCUS_RING)}
      style={style}
      aria-label={name}
      onClick={onPress}
    >
      {text}
    </button>
  )
}
