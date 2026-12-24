/**
 * PublicNextSteps — where a shared pilot's page ends for a reader with no
 * account (r7 G9): build a pilot of your own. A friend opening the link
 * is never left at a dead end. Loaded only for that reader (`PublicSheet`).
 */

import type { CSSProperties } from 'react'
import { Button, tokens } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'

/** Its side gutter is the page's (`.su-sheet-public-next`). */
const STEPS = {
  backgroundColor: tokens.themed.wkBg,
  display: 'flex',
  flexWrap: 'wrap',
  gap: tokens.space[12],
  justifyContent: 'center'
} satisfies CSSProperties

export function PublicNextSteps() {
  return (
    <nav
      aria-label={buildSheetCopy('yourNextStep')}
      className="su-page-gutters su-sheet-public-next"
      style={STEPS}
    >
      <Button href="/pilots/new" variant="primary" size="full">
        {buildSheetCopy('buildYourOwnPilot')}
      </Button>
    </nav>
  )
}
