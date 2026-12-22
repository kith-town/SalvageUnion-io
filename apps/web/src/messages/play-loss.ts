/** The words of a System or Module lost to a roll in Play: the strip's ask and its dialog. */

import { messages } from './define'

export const playLossCopy = messages({
  lostSystem: '{mech} loses a System.',
  lostModule: '{mech} loses a Module.',
  chooseSystem: 'Choose the System',
  chooseModule: 'Choose the Module',
  skip: 'Skip',
  skipLoss: 'Destroy nothing this time',
  whichSystem: 'Which System is destroyed?',
  whichModule: 'Which Module is destroyed?',
  whoChooses: 'The Mediator chooses it, or it is picked at random.',
  destroy: 'Mark it Destroyed',
  pickOne: 'Pick the part that is destroyed.',
  damagedPart: '{name} (Damaged)',
  usesPart: '{name}, {left} of {max} Uses',
  destroyedFeed: '{mech} · {name} is destroyed',
  rolledAgain: '{name} was marked Destroyed for the roll this one replaces.',
  restoreIt: 'Restore it',
  restoredFeed: '{mech} · {name} is not destroyed after all'
})
