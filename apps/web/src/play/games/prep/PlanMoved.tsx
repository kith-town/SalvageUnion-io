import type { CSSProperties } from 'react'
import { Banner } from '../../../components/app'
import { Button, tokens } from '../../../components/index'
import { playGamesCopy } from '../../../messages/play-games'

const STACK = {
  display: 'flex',
  flexDirection: 'column',
  gap: tokens.space[8]
} satisfies CSSProperties
const CHOICES = { display: 'flex', flexWrap: 'wrap', gap: tokens.space[8] } satisfies CSSProperties

/** The plan was saved on another screen first: which of the two to keep. */
export function PlanMoved({ choose }: { choose: (which: 'mine' | 'newer') => void }) {
  return (
    <div style={STACK}>
      <Banner warnings={[{ severity: 'warn', message: playGamesCopy('planMoved') }]} />
      <div style={CHOICES}>
        <Button size="compact" onClick={() => choose('mine')}>
          {playGamesCopy('planKeepMine')}
        </Button>
        <Button size="compact" onClick={() => choose('newer')}>
          {playGamesCopy('planUseNewer')}
        </Button>
      </div>
    </div>
  )
}
