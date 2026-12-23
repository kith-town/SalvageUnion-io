/**
 * The edits made offline that could not be saved (`replica/refusedEdits.ts`),
 * each by its unit and what it changes, with Apply again and Discard. Closed,
 * they stay on the device, and it opens again on the next load or refusal.
 */

import type { CSSProperties } from 'react'
import { useState } from 'react'
import { DialogActions } from '../../components/app'
import { Button, Callout, ModalShell, Text, tokens } from '../../components/index'
import { reportWriteFailure } from '../../lib/runWrite'
import { useGameData } from '../../lib/useGameData'
import { buildAccountCopy } from '../../messages/build-account'
import type { RefusedEdit } from '../../replica/outbox'
import { dropRefusedEdit } from '../../replica/outbox'
import { applyAgain } from '../../replica/refusedEdits'
import { useUnits } from '../../replica/units'
import { unitName } from './keptHere.model'
import { refusedLines, refusedPatch } from './refusedEdits.model'

const BODY = {
  backgroundColor: tokens.themed.surface,
  display: 'grid',
  gap: tokens.space[16],
  padding: tokens.space[20]
} satisfies CSSProperties

const EDIT = { display: 'grid', gap: tokens.space[8] } satisfies CSSProperties
const NAME = { fontWeight: tokens.weight.bold } satisfies CSSProperties

function Edit({ edit, named }: { edit: RefusedEdit; named: boolean }) {
  const [pending, setPending] = useState(false)
  const units = useUnits()
  const here = units.get(edit.unit, edit.op.unitId) !== null
  const name = unitName({ unit: edit.unit, id: edit.op.unitId })
  const lines = refusedLines(edit, units, named)
  const answer = (act: () => Promise<void>) => {
    setPending(true)
    void act()
      .catch(reportWriteFailure)
      .finally(() => setPending(false))
  }
  return (
    <Callout>
      <div style={EDIT}>
        <Text style={NAME}>{name}</Text>
        <ul>
          {lines.map(line => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <Text variant="note">
          {lines.length === 0
            ? buildAccountCopy('refusedAlready')
            : buildAccountCopy('refusedWhy', { reason: edit.refused })}
        </Text>
        <DialogActions>
          <Button
            variant="ghost"
            size="compact"
            disabled={pending}
            aria-label={buildAccountCopy('refusedDiscardNamed', { name })}
            onClick={() => answer(() => dropRefusedEdit(edit.op.id))}
          >
            {buildAccountCopy('refusedDiscard')}
          </Button>
          {here && lines.length > 0 && (
            <Button
              variant="primary"
              size="compact"
              disabled={pending}
              aria-label={buildAccountCopy('refusedApplyNamed', { name })}
              onClick={() => answer(() => applyAgain(edit, refusedPatch))}
            >
              {buildAccountCopy('refusedApply')}
            </Button>
          )}
        </DialogActions>
      </div>
    </Callout>
  )
}

export function RefusedEditsDialog({
  edits,
  open,
  onClose
}: {
  edits: readonly RefusedEdit[]
  open: boolean
  onClose: () => void
}) {
  // The lines name the book's things, so they wait for it; failed, the fields alone.
  const { ready, error } = useGameData()
  return (
    <ModalShell
      open={(ready || error !== null) && open}
      onOpenChange={next => {
        if (!next) onClose()
      }}
      title={buildAccountCopy('refusedTitle')}
      width="narrow"
    >
      <div style={BODY}>
        <Text>{buildAccountCopy('refusedIntro')}</Text>
        {edits.map(edit => (
          <Edit key={edit.op.id} edit={edit} named={ready} />
        ))}
      </div>
    </ModalShell>
  )
}
