/**
 * WizardDrafts — the Builder's lines for the builds this browser keeps as
 * drafts ("Draft: Hacker pilot · Discard · Resume"), signed in or out: a build left
 * mid-wizard is said where the reader lands, not only behind + New again.
 * Nothing with no draft; Discard asks first. A draft is the browser's (`wizardDraft.ts`),
 * read as the page draws; `onDiscard` redraws what else names one (`BuildStartHere`).
 */

import type { SheetKind } from 'game-domain/entityKinds'
import type { CSSProperties } from 'react'
import { useState } from 'react'
import { ConfirmDialog } from '../../components/app'
import { Button, Callout, tokens } from '../../components/index'
import { useGo } from '../../components/shared/useGo'
import { wizardDrafts } from '../../lib/wizard/draftSummary'
import { clearWizardDraft, DRAFT_SCOPE, wizardDraftKey } from '../../lib/wizard/wizardDraft'
import { buildWizardCopy } from '../../messages/build-wizard'

const NEW_PATH: Record<SheetKind, string> = {
  pilot: '/pilots/new',
  mech: '/mechs/new',
  crawler: '/crawlers/new'
}

const LIST = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[8],
  listStyle: 'none',
  margin: 0,
  padding: 0
} satisfies CSSProperties

const LINE = {
  alignItems: 'center',
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[12],
  justifyContent: 'space-between'
} satisfies CSSProperties

const ACTS = { display: 'flex', gap: tokens.space[8] } satisfies CSSProperties

export function WizardDrafts({ onDiscard }: { onDiscard?: (() => void) | undefined }) {
  const go = useGo()
  const [discarding, setDiscarding] = useState<SheetKind | null>(null)
  const drafts = wizardDrafts()
  if (drafts.length === 0) return null
  return (
    <Callout tone="ink">
      <ConfirmDialog
        open={discarding !== null}
        onOpenChange={open => !open && setDiscarding(null)}
        title={buildWizardCopy('discardThisDraft')}
        tone="danger"
        body={buildWizardCopy('thisDraftIsTheOnlyCopy')}
        confirmLabel={buildWizardCopy('discard')}
        onConfirm={() => {
          if (discarding !== null) clearWizardDraft(wizardDraftKey(discarding))
          onDiscard?.()
        }}
      />
      <ul
        aria-label={buildWizardCopy(
          DRAFT_SCOPE === 'tab' ? 'draftsInThisTab' : 'draftsInThisBrowser'
        )}
        style={LIST}
      >
        {drafts.map(draft => (
          <li key={draft.kind} style={LINE}>
            <span>{buildWizardCopy('draftLine', { label: draft.label })}</span>
            <span style={ACTS}>
              <Button
                size="compact"
                variant="ghost"
                aria-label={buildWizardCopy('discardNamed', { label: draft.label })}
                onClick={() => setDiscarding(draft.kind)}
              >
                {buildWizardCopy('discard')}
              </Button>
              <Button
                size="compact"
                aria-label={`${buildWizardCopy('resume')}: ${draft.label}`}
                onClick={() => go(NEW_PATH[draft.kind], { mode: 'guided' })}
              >
                {buildWizardCopy('resume')}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </Callout>
  )
}
