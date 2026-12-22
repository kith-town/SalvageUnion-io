/**
 * Whether the wizard has taught its rules yet (r7 F10): once the player has a
 * finished build of their own, a step's long rule box shows as one "Rules for
 * this step" line that opens in place (`RuleBrief`), since by the tenth build
 * it is only scrolling. A newcomer, signed out or with nothing built, reads
 * every rule. `WizShell` answers it for the steps it draws; anywhere else
 * (Play's blocked action) it is false.
 */

import { createContext, useEffect, useState } from 'react'
import { WIZ_TAUGHT_KEY } from '../../lib/accountHint'
import { useOwnUnits } from '../../lib/entities/entities'
import { localStore } from '../../lib/safeLocalStorage'

export const WizTaughtContext = createContext(false)

function wasTaught(): boolean {
  try {
    return localStore()?.getItem(WIZ_TAUGHT_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * True once the player owns a finished Pilot, Mech or Union Crawler. This
 * browser remembers it until sign-out, because a wizard opened by a link draws
 * before the units have loaded, and a box that folded then pulled the step up.
 */
export function useWizTaught(): boolean {
  const pilots = useOwnUnits('pilot').length
  const mechs = useOwnUnits('mech').length
  const crawlers = useOwnUnits('crawler').length
  const [remembered] = useState(wasTaught)
  const owns = pilots + mechs + crawlers > 0
  useEffect(() => {
    if (!owns) return
    try {
      localStore()?.setItem(WIZ_TAUGHT_KEY, '1')
    } catch {
      // Full or blocked storage: the box folds once the units have loaded.
    }
  }, [owns])
  return owns || remembered
}
