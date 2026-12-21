/** The words of apps/web/src/routes/s: the message catalogue (ADR-054). */

import { messages } from './define'

export const routesSCopy = messages({
  thisShareLinkHasBeen: 'This share link has been retired',
  snapshotLinksNoLongerShow:
    'Snapshot links no longer show a sheet. If someone sent you this one, ask them to share their live public sheet instead — that link stays up to date as they play.'
})
