import type { CSSProperties } from 'react'
import { sharedCopy } from '../../messages/components-shared'
import { useSync } from '../../replica/syncContext'
import { tokens } from '../index'

/**
 * The sync line (ADR-030 §1): one line under the header, and the only place
 * the app words being offline (chrome K5).
 *
 * Shown only while a signed-in session is cut off: `offline` (the server
 * unreachable; own units but a crawler still edit, into the outbox) or `outdated` (this tab is updating to a new build). It is
 * never shown signed out, where there is nothing to be disconnected from and
 * the bar offers sign-in instead, nor while `syncing`, the sub-second
 * handshake every load passes through: a line that flashes on every load
 * trains people to ignore it. It keeps to the app's own status and not the
 * browser's (the kit's `st-offline`): a server that is down is offline too.
 *
 * It says the consequence and not only the condition. What cannot be done
 * meanwhile is switched off where it stands, and a refused write's toast says
 * what happened to that change.
 */

const LINE = {
  backgroundColor: tokens.themed.surface,
  borderBottom: `${tokens.space[2]} solid ${tokens.themed.ink}`,
  color: tokens.themed.ink,
  fontFamily: tokens.font.body,
  fontSize: tokens.fontSize.body,
  fontWeight: tokens.weight.semibold,
  lineHeight: 'calc(20 / 14)',
  margin: 0,
  paddingBlock: tokens.space[8],
  paddingInline: 'var(--su-page-gutter-inline)'
} satisfies CSSProperties

export function SyncLine() {
  const { status, outdated } = useSync()
  if (!outdated && status !== 'offline') return null
  if (status === 'signedOut' || status === 'syncing') return null
  return (
    <p role="status" className="su-page-gutters" style={LINE} data-print="hide">
      {sharedCopy(outdated ? 'readOnlyUpdating' : 'offlineLine')}
    </p>
  )
}
