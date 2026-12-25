/** The words of apps/web/src/lib/sharing: the message catalogue (ADR-054). */

import { messages } from './define'

export const libSharingCopy = messages({
  onlyMe: 'Only me',
  myGamesCrew: 'My Campaign’s crew',
  publicLink: 'Public (anyone with the link)',
  itsGame: 'its Campaign',
  sheetPrivateInGame: 'It’s in {game}, so its crew can see it. Move it to your Builder to hide it.',
  sheetPrivateOnShelf: 'Only you can see this.',
  sheetGameInGame: 'Everyone in {game} can see it.',
  // An NPC in a Game is its Mediator's (r3 A3), on the field too: the Opposition
  // is never shown to players. The crew sees one that crews its crawler (r5 B12).
  onlyTheMediator: 'Only the Mediator',
  npcMediatorOnly: 'It’s in {game}. Only the Mediator can see it.',
  npcCrewLater: 'Players see an NPC once it’s crewing the crawler.',
  crawlerGameOnShelf:
    'Add it to a Campaign to share it with the crew. Only the Mediator can do that.',
  sheetGameOnShelf: 'Add it to a Campaign to share it with the crew.',
  sheetLink:
    'Anyone with the link can read it, no account needed. They see everything on the sheet, bio included, and it updates as you play.',
  patternPrivate: 'Only you can see this.',
  patternNoGame: 'Join or start a Campaign to share with its crew.',
  patternGame: 'Everyone in {game} can see it and build from it.',
  patternLink: 'A public page anyone can read and copy.',
  patternLinkCredited: 'A public page anyone can read and copy. It shows your display name.',
  patternLinkCreditedAs: 'A public page anyone can read and copy. It says {name} made it.',
  patternLinkNoName:
    'A public page anyone can read and copy. You have no display name, so it says “a player”. Set one in Your account.'
})
