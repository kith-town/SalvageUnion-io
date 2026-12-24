import { heatDangerFrom } from '../../components/app'
import type { UnitReading } from '../../lib/units/unitModel'
import { PlayVital } from '../PlayVital'

/** The pools a table watches, each in its unit's tone, in the one stat order. */
const VITALS = [
  ['HP', 'pilot'],
  ['AP', 'pilot'],
  ['SP', 'mech'],
  ['EP', 'mech'],
  ['Heat', 'mech']
] as const

type Vital = (typeof VITALS)[number][0]

/** A reading's `value/max`, as numbers; null for one that is not a pool. */
function poolOf(readings: readonly UnitReading[], label: string) {
  const reading = readings.find(r => r.label === label)
  const [value, max] = String(reading?.value ?? '')
    .split('/')
    .map(Number)
  if (!Number.isFinite(value) || !Number.isFinite(max) || !max) return null
  return { value: value ?? 0, max }
}

/** A unit's vitals as read-only gauges, two across; `without` leaves some out. */
export function UnitVitals({
  readings,
  without = []
}: {
  readings: readonly UnitReading[]
  without?: readonly Vital[]
}) {
  return (
    <div className="su-grid su-crew-plate__vitals">
      {VITALS.map(([label, tone]) => {
        const pool = without.includes(label) ? null : poolOf(readings, label)
        return (
          pool !== null && (
            <PlayVital
              key={label}
              label={label}
              {...pool}
              tone={tone}
              {...(label === 'Heat' ? { danger: heatDangerFrom(pool.max) } : {})}
            />
          )
        )
      })}
    </div>
  )
}
