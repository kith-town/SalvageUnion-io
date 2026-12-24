import { themed } from '../../design/tokens'
import { C_MAX_LIVE, C_VALUE, C_VALUE_LIVE } from './vitalGaugeCompact'

/**
 * A compact `VitalGauge`'s value, "7/10". A live gauge's is `large`: the
 * number at 22px, its max small beside it.
 */
export function VitalGaugeValue({
  shown,
  max,
  large
}: {
  shown: number
  max: number
  large: boolean
}) {
  return (
    <span
      style={{
        ...(large ? C_VALUE_LIVE : C_VALUE),
        color: shown > max ? themed.badInk : themed.ink
      }}
    >
      {shown}
      {large ? <span style={C_MAX_LIVE}>/{max}</span> : `/${max}`}
    </span>
  )
}
