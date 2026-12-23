/**
 * DraftGate — the question a "Build with this" link asks when the browser keeps
 * a draft built on another pick ("Resume your Hacker pilot draft, or start a
 * new Scout pilot?"). A link never reopens an old draft silently and never
 * discards one: Resume opens the draft and drops the link's pick from the
 * address; Start new discards the draft and opens the wizard on the link's.
 * Asked once, as the wizard would open; with nothing to choose between, the
 * wizard opens as it always did (`draftConflict`).
 */

import type { SheetKind } from 'game-domain/entityKinds'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { SplitPage } from '../../components/app'
import { Button } from '../../components/index'
import type { DraftLinkPicks } from '../../lib/wizard/draftSummary'
import { draftConflict } from '../../lib/wizard/draftSummary'
import { clearWizardDraft, wizardDraftKey } from '../../lib/wizard/wizardDraft'
import { buildWizardCopy } from '../../messages/build-wizard'
import '../../styles/build/wizard.css'
import { WizChoice } from './WizChoice'

const KIND_LABEL: Record<SheetKind, string> = { pilot: 'Pilot', mech: 'Mech', crawler: 'Crawler' }

export function DraftGate({
  kind,
  picks,
  onResume,
  children
}: {
  kind: SheetKind
  /** The link's picks, as the route parsed them. */
  picks: DraftLinkPicks
  /** Resume chosen: drop the link's pick from the address. */
  onResume: () => void
  /** The wizard, mounted once there is nothing left to ask. */
  children: ReactNode
}) {
  // Read once, as the wizard would open: the draft is the browser's.
  const [asking, setAsking] = useState(() => draftConflict(kind, picks))
  // Resume holds the wizard back until the link's pick has left the address:
  // mounted with it, the wizard would lay the pick over the draft it restores.
  const [resuming, setResuming] = useState(false)
  if (resuming) return draftConflict(kind, picks) === null ? children : null
  if (asking === null) return children
  const question = buildWizardCopy('resumeOrStartNew', asking)
  return (
    <SplitPage
      tone={kind}
      name={buildWizardCopy('new', { label: KIND_LABEL[kind] })}
      sideLabel={buildWizardCopy('yourBuild')}
    >
      <WizChoice
        title={question}
        body={buildWizardCopy('resumeOrStartNewNote')}
        acts={
          <>
            <Button
              variant="primary"
              onClick={() => {
                setResuming(true)
                onResume()
              }}
            >
              {buildWizardCopy('resumeDraft', { draft: asking.draft })}
            </Button>
            <Button
              onClick={() => {
                clearWizardDraft(wizardDraftKey(kind))
                setAsking(null)
              }}
            >
              {buildWizardCopy('startNew', { fresh: asking.fresh })}
            </Button>
          </>
        }
      />
    </SplitPage>
  )
}
