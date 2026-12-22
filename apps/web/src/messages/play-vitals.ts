/** The words of a vital's amount box: taking, adding, and proposing either to its player. */

import { messages } from './define'

export const playVitalsCopy = messages({
  takeAmount: 'Take {amount} from {label}',
  addAmount: 'Add {amount} to {label}',
  proposeTakeAmount: 'Propose − {amount} {label}',
  proposeAddAmount: 'Propose + {amount} {label}',
  proposeTake: 'Propose − {amount}',
  proposeAdd: 'Propose + {amount}',
  amountMustBe: 'Type a whole number, 1 or more.'
})
