import type { CSSProperties } from 'react'
import { heatDangerFrom, VitalGauge } from '../../components/app'
import type { CSSVarStyle } from '../../components/index'
import type { UnitReading } from '../../lib/units/unitModel'

/** The pools a table watches, each in its unit's tone, in the one stat order. */
const VITALS = [
  ['HP', 'pilot'],
  ['AP', 'pilot'],
  ['SP', 'mech'],
  ['EP', 'mech'],
  ['Heat', 'mech']
] as const

/** The gauge's `--tone` pair per unit, in its ontology hue. */
const TONES: Record<(typeof VITALS)[number][1], CSSVarStyle> = {
  pilot: { '--tone': 'var(--color-pilot)', '--tone-deep': 'var(--color-sheet-pilot-deep)' },
  mech: { '--tone': 'var(--color-mech)', '--tone-deep': 'var(--color-sheet-mech-deep)' }
}

const GAUGE = { minWidth: 0 } satisfies CSSProperties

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
            <div key={label} style={GAUGE}>
              <VitalGauge
                size="compact"
                label={label}
                {...pool}
                danger={label === 'Heat' ? heatDangerFrom(pool.max) : undefined}
                readOnly
                style={TONES[tone]}
              />
            </div>
          )
        )
      })}
    </div>
  )
}
