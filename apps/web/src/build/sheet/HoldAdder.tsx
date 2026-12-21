/**
 * HoldAdder — a hold's own intake form.
 */

import type { CargoLot } from 'game-domain/schemas/cargoLot'
import { makeScrapLot, makeUnitLot } from 'game-domain/schemas/cargoLot'
import type { CSSProperties } from 'react'
import { useId, useRef, useState } from 'react'
import { AdderBox, AdderField } from '../../components/app'
import { Button, Input, Segmented, SegmentedOption, tokens } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'

/** A slot cost is a non-negative INTEGER (`CargoLotSchema.units` is `.int()`). */
function coerceSlots(raw: string): number {
  const parsed = Math.trunc(Number(raw))
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0
}

// — The intake form —

/** The intake sits 12px under the manifest. */
const ADDER = { marginTop: tokens.space[12] } satisfies CSSProperties

/** A compact `Input`: tighter and smaller than its own skin. */
const NAME_INPUT = { width: '144px', flex: 1 } satisfies CSSProperties

const NUMBER_INPUT = { width: '56px' } satisfies CSSProperties

/** Clamp a typed tech level to the 1–6 scrap range. */
function coerceTl(raw: string): number {
  const n = Math.trunc(Number(raw))
  if (!Number.isFinite(n)) return 1
  return Math.min(6, Math.max(1, n))
}

/**
 * HoldAdder — a container's own intake form, added straight into that
 * container. Needs NO counterpart on the other side of the boundary (the mech
 * hold works with no crawler; the Storage Bay works with no docked mech). A
 * Kind toggle picks what is entered:
 *   - `Cargo` (default) — a free-text SEALED unit lot (name + slot cost) via
 *     `makeUnitLot`, the original behaviour.
 *   - `Scrap` — an arbitrary bulk SCRAP lot at a chosen tech level (1–6) via
 *     `makeScrapLot`, so a crawler (or mech) can stow scrap by hand. Into a
 *     mech it joins the row of its Tech Level; into the Storage Bay it goes
 *     to the crawler's scrap pool, the one Scrap it has (r5 B3).
 * The verb is the side's intake word — 'Load' into the mech hold, 'Stow' into
 * the crawler Storage Bay.
 */
export function HoldAdder({
  onAdd,
  verb,
  containerLabel
}: {
  onAdd: (lot: CargoLot) => void
  verb: string
  containerLabel: string
}) {
  const slotsId = useId()
  const tlId = useId()
  const [kind, setKind] = useState<'cargo' | 'scrap'>('cargo')
  const [name, setName] = useState('')
  const [amount, setAmount] = useState(1)
  const [tl, setTl] = useState(1)

  const nameRef = useRef<HTMLInputElement>(null)
  const amountRef = useRef<HTMLInputElement>(null)

  const canCommit = kind === 'scrap' ? amount > 0 : name.trim().length > 0

  function commit() {
    if (!canCommit) return
    if (kind === 'scrap') {
      onAdd(makeScrapLot(tl, amount))
    } else {
      onAdd(makeUnitLot(name.trim(), { units: coerceSlots(String(amount)) }))
    }
    setName('')
    setAmount(1)
    // The next lot starts where this one did (r5 C4).
    const first = kind === 'scrap' ? amountRef : nameRef
    first.current?.focus()
  }

  // Enter in any of the form's fields loads, as Load does (r5 C4).
  const onEnter = (e: { key: string; preventDefault: () => void }) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    commit()
  }

  return (
    <AdderBox style={ADDER}>
      {/* Kind toggle — Cargo (named lot) vs Scrap (TL bulk lot). */}
      <Segmented label={buildSheetCopy('cargoKind')} size="compact">
        {(['cargo', 'scrap'] as const).map(k => (
          <SegmentedOption key={k} pressed={kind === k} onClick={() => setKind(k)}>
            {k === 'cargo' ? buildSheetCopy('cargo') : buildSheetCopy('scrap')}
          </SegmentedOption>
        ))}
      </Segmented>

      {kind === 'cargo' ? (
        <Input
          size="compact"
          type="text"
          value={name}
          aria-label={buildSheetCopy('newCargoName')}
          placeholder={buildSheetCopy('cargoName')}
          ref={nameRef}
          onChange={e => setName(e.target.value)}
          onKeyDown={onEnter}
          style={NAME_INPUT}
        />
      ) : (
        <AdderField label={buildSheetCopy('tech3')} htmlFor={tlId}>
          <Input
            size="compact"
            id={tlId}
            type="number"
            numeric
            min={1}
            max={6}
            step={1}
            value={tl}
            aria-label={buildSheetCopy('scrapTechLevel')}
            onChange={e => setTl(coerceTl(e.target.value))}
            onKeyDown={onEnter}
            style={NUMBER_INPUT}
          />
        </AdderField>
      )}

      <AdderField
        label={kind === 'scrap' ? buildSheetCopy('qty') : buildSheetCopy('slots')}
        htmlFor={slotsId}
      >
        <Input
          size="compact"
          id={slotsId}
          type="number"
          numeric
          min={0}
          step={1}
          value={amount}
          aria-label={
            kind === 'scrap' ? buildSheetCopy('scrapQuantity') : buildSheetCopy('newCargoSlotCost')
          }
          // `CargoLotSchema.units` is `.int()`, and a `type="number"` field still
          // accepts a typed "1.5". Without truncating here the lot fails its Zod
          // parse on commit — and since the form clears itself immediately, the
          // cargo would just vanish. Coerce at the edge instead.
          ref={amountRef}
          onChange={e => setAmount(coerceSlots(e.target.value))}
          onKeyDown={onEnter}
          style={NUMBER_INPUT}
        />
      </AdderField>
      <Button
        variant="pencil"
        size="compact"
        disabled={!canCommit}
        aria-label={buildSheetCopy('intoThe', { verb, kind, containerLabel })}
        onClick={commit}
      >
        {verb}
      </Button>
    </AdderBox>
  )
}
