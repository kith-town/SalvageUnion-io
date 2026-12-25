/** The words of apps/web/src/build/sharing: the message catalogue (ADR-054). */

import { messages } from './define'

export const buildSharingCopy = messages({
  qrCodeLinkingToThis: 'QR code linking to this sheet',
  whichGame: 'Which Campaign',
  copyPublicLink: 'Copy public link',
  copy: 'Copy',
  publicLink: 'Public link',
  scanToOpenOnAnother: 'Scan to open on another device.',
  shareStatus: 'Share status',
  chooseWhoCanSee: 'Choose who can see {name}.',
  whoeverCanSeeGetsA: 'Anyone who can see {name} can read it. They can’t change it.',
  sharingNeedsAnAccountThe: 'You need an account to share. Nobody needs one to read it.',
  sharingSettingsNeedALive: 'You need to be online to change sharing.',
  whoCanSeeIt: 'Who can see it',
  sharedSeparately: 'Shared separately',
  alsoShare: 'Also share {names}',
  andName: '{first} and {second}',
  shareOnReference: 'Share on the Reference',
  shareOnReferenceHint:
    'Lists it under Homebrew on its Chassis page and on the Homebrew page, with your name.',
  moveToACampaign: 'Move to a Campaign…',
  shareNotSaved: 'That could not be saved. Try again.',
  shareCouldNotLoad: 'Sharing could not load. Close this and try again.',
  couldNotCopy: 'Could not copy. Select the link and copy it manually.'
})
