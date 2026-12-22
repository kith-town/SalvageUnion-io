/** A Down unit's Critical result, named once: a press opens its row (r6 A4), where a re-roll is for this unit. */

import { Button, Text } from '../components/index'
import type { DownResult } from './zeroVital.model'
import { openDownResult } from './zeroVital.model'

export function DownResultLine({ unitId, result }: { unitId: string; result: DownResult }) {
  return (
    <Text variant="note">
      <Button variant="ghost" size="compact" onClick={() => openDownResult(unitId, result)}>
        {result.text}
      </Button>
    </Text>
  )
}
