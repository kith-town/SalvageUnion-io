/**
 * InjuryEditor: a Pilot's Critical Injuries in Edit, beside the Conditions and
 * in the same well: each a chip with its ×, then one button a kind. A kind
 * opens a field for what happened, which may stay blank; Add or Enter takes the
 * injury, and so does leaving the field with words in it; Escape or Cancel
 * drops it. Max HP follows the list by itself.
 */

import type { Pilot } from 'game-domain/schemas/pilot'
import type { CSSProperties } from 'react'
import { useState } from 'react'
import { Conditions } from '../../components/app'
import { Button, EmptyState, Input, tokens } from '../../components/index'
import type { Injury } from '../../lib/rules/injuries'
import { injuryLines, injuryName, twinOf } from '../../lib/rules/injuries'
import { buildSheetCopy } from '../../messages/build-sheet'
import { CHIP_WELL, FACT_DRAFT } from './chipWell.model'

/** Add and Cancel, side by side. */
const ANSWERS = { display: 'inline-flex', gap: tokens.space[6] } satisfies CSSProperties

const KINDS = ['minor', 'major'] as const

export function InjuryEditor({
  pilot,
  onAdd,
  onRemove
}: {
  pilot: Pick<Pilot, 'injuries'>
  onAdd: (injury: Injury) => void
  onRemove: (injury: Injury, twin: number) => void
}) {
  const [draft, setDraft] = useState<Injury | null>(null)
  const injuries = pilot.injuries ?? []
  const lines = injuryLines(pilot)
  function commit() {
    if (draft === null) return
    onAdd({ ...draft, note: draft.note.trim() })
    setDraft(null)
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: a labelled group, not a form's fieldset
    <div
      role="group"
      aria-label={buildSheetCopy('injuries')}
      style={CHIP_WELL}
      data-chip-well=""
      onMouseDown={event => {
        // A press on Add, Cancel or a chip's × keeps the field's focus, so its
        // blur never answers first.
        if (draft !== null && !(event.target instanceof HTMLInputElement)) event.preventDefault()
      }}
      onBlur={event => {
        // Another window or tab: the field is still the one being typed in.
        if (!document.hasFocus()) return
        // Left with words in it (Done, another field), the draft is kept, as a
        // condition's is. Its own buttons are inside the well: not leaving.
        if (draft === null || event.currentTarget.contains(event.relatedTarget)) return
        if (draft.note.trim() === '') setDraft(null)
        else commit()
      }}
    >
      {lines.length === 0 && draft === null && (
        <EmptyState variant="inline" body={buildSheetCopy('noInjuriesYet')} />
      )}
      {lines.length > 0 && (
        <Conditions
          conditions={lines}
          onRemove={(_line, index) => {
            const healed = injuries[index]
            if (healed) onRemove(healed, twinOf(injuries, index))
          }}
          removeLabel={item => buildSheetCopy('removeSubjectItem', { subject: 'injury', item })}
        />
      )}
      {draft === null ? (
        KINDS.map(severity => (
          <Button key={severity} size="mini" onClick={() => setDraft({ severity, note: '' })}>
            {buildSheetCopy('addInjury', { injury: injuryName(severity) })}
          </Button>
        ))
      ) : (
        <>
          <Input
            size="compact"
            autoFocus
            value={draft.note}
            placeholder={buildSheetCopy('injuryNote')}
            aria-label={buildSheetCopy('injuryNoteOf', { injury: injuryName(draft.severity) })}
            onChange={event => setDraft({ ...draft, note: event.target.value })}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                commit()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                setDraft(null)
              }
            }}
            style={{ width: FACT_DRAFT }}
          />
          <span style={ANSWERS}>
            <Button size="compact" variant="primary" onClick={commit}>
              {buildSheetCopy('addInjury', { injury: injuryName(draft.severity) })}
            </Button>
            <Button size="compact" variant="ghost" onClick={() => setDraft(null)}>
              {buildSheetCopy('cancel')}
            </Button>
          </span>
        </>
      )}
    </div>
  )
}
