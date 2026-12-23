/** The words of the Actions list: the everyday group, and a table of an action's own. */

import { messages } from './define'

export const playActionsCopy = messages({
  everydayActions: 'Actions every Pilot has',
  damagedLock: 'Damaged',
  rolledOwn: 'Rolled {roll}. {text}',
  rolledOwnSays: 'Rolled {roll}',
  nowAddHp: 'Now add {hp} HP to whoever you treated. It is not added for you.',
  needsMore: 'Needs {cost} {pool}, you have {left}',
  noUsesLeft: 'No Uses left',
  alreadyRolled: 'Already rolled',
  alreadyRolled2: 'Already rolled: {table}'
})
