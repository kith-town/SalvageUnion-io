/** The words of apps/web/src/build/account: the message catalogue (ADR-054). */

import { messages } from './define'

export const buildAccountCopy = messages({
  suggestOrReport: 'Suggest or report',
  feedbackThanks: 'Thank you! Your note is on its way to the workshop.',
  send: 'Send',
  sending: 'Sending…',
  sayALittleMore: 'Say a little more: at least {min} characters.',
  yourNoteCouldNotBeSent: 'Your note could not be sent. Try again.',
  yourNoteIsEmailed:
    'Your note is emailed to us, without your name. If you’d like an answer, say how to reach you.',
  kindOfNote: 'Kind of note',
  suggestion: 'Suggestion',
  reportAProblem: 'Report a problem',
  whatWentWrongAndWhere: 'What went wrong, and where',
  yourIdea: 'Your idea',
  whatWentWrongAndOnWhichPage: 'What went wrong, and on which page?',
  whatWouldYouLike: 'What would you like?',
  metrics: 'Metrics',
  accounts: 'Accounts',
  pilots: 'Pilots',
  mechs: 'Mechs',
  crawlers: 'Crawlers',
  npcs: 'NPCs',
  patterns: 'Patterns',
  games: 'Campaigns',
  gamesWithTwoOrMore: 'Campaigns with 2+',
  botServers: 'Bot servers',
  botServersSevenDays: 'Bot servers, 7 days',
  downtimeAtAGame: 'Downtime at a Campaign',
  downtimeSolo: 'Downtime solo',
  groupSessionsStarted: 'Group sessions started',
  nothingTalliedYet: 'Nothing tallied yet: no Downtime and no bot command.',
  weekOf: 'Week of',
  theMetrics: 'the metrics',
  thereIsNothingHereFor: 'There is nothing here for you.',
  totals: 'Totals',
  eachWeek: 'Each week',
  signingInWithDiscord: 'Signing in…',
  signingOut: 'Signing out…',
  yourAccount: 'your account',
  noAccountIsHeldFor: 'No account is held for this sign-in.',
  displayName: 'Display name',
  yourAccountName: 'Your account name',
  displayNameHint: 'What your crewmates see. Left empty, your account name is used.',
  saving: 'Saving…',
  save: 'Save',
  saved: 'Saved',
  yourData: 'Your data',
  everythingYouOwnCrewmatesCharacters:
    'Everything you own. Crewmates’ characters and shared crawlers are theirs.',
  dataIsNotABackup:
    'It is a copy to keep, and cannot be imported. For sheets you can bring back, use Backups in the Builder.',
  downloadMyData: 'Download my data',
  deleteAccount: 'Delete account',
  // One list, said by the section and its dialog alike (r5 C13).
  deletesYourPilotsAndMechs:
    'Deletes your Pilots, Mechs, Crawlers and NPCs, your patterns and Homebrew, and the sheets you shared. Campaigns you are in survive: their crawler stays, and one you are the Mediator of passes to its longest-standing member. Your Pilots come off your seats on Kith.town too. Your Kith.town and Duality.town accounts are separate and stay.',
  cannotBeUndone: 'This cannot be undone.',
  deleteMyAccount: 'Delete my account',
  deleteYourAccount: 'Delete your account?',
  yourAccountTakes:
    'your Pilots, Mechs, Crawlers and NPCs, your patterns and Homebrew, and the sheets you shared. They go from this browser and from your seats on Kith.town too.',
  yourAccountLeaves:
    'the Campaigns you are in carry on without you, and your Kith.town and Duality.town accounts stay.',
  permanentlyDelete: 'Permanently delete',
  deleting: 'Deleting…',
  yourAccountIsUnreachableRight:
    'Your account is unreachable right now. Reconnect to change your settings.',
  youAreNotSignedIn:
    'You are not signed in. Signed out, the app is read-only: building anything needs an account.',
  yourAccountTitle: 'Your account',
  signInToSuggestOrReport:
    'Sign in to send a suggestion or report a problem. You come straight back here.',
  feedbackNeedsAConnection: 'Your account is unreachable right now. Reconnect to send a note.',
  signOut: 'Sign out',
  notSignedOut: 'You are still signed in: that didn’t go through. Try again in a moment.',
  signOutNotNoted:
    'That didn’t go through, so the next Sign in here may open your account again. If others use this browser, sign in and then sign out.',
  signedOutCopyLeft:
    'You are signed out, but your work could not be removed from this browser. Clear this site’s data in your browser to remove it.',
  draftKept: '{name} (draft)',
  draftNpc: 'NPC',
  planUnsaved: 'a Campaign plan',
  changeOnItsWay: 'a change still being saved',
  changeDeclined: 'a change that was refused ({reason})',
  refusedTitle: 'Changes not saved',
  refusedIntro:
    'You made these offline, and they are not on the sheet. They stay on this device until you apply or discard them. Each line shows the sheet now, then the sheet with your change.',
  refusedWhy: 'Not saved: {reason}',
  refusedAlready: 'There is nothing left to change on the sheet.',
  refusedFull: 'Full',
  refusedIntact: 'Intact',
  refusedDamaged: 'Damaged',
  refusedDestroyed: 'Destroyed',
  refusedCopy: '{name} #{copy}',
  refusedYes: 'Yes',
  refusedNo: 'No',
  refusedApply: 'Apply again',
  refusedApplyNamed: 'Apply again: {name}',
  refusedDiscard: 'Discard',
  refusedDiscardNamed: 'Discard: {name}',
  buildAndRunYourSalvage:
    'Build and run your Salvage Union crew — Pilots, Mechs and Union Crawlers. Everything you build is kept in your account, saved as you go, and ready to share with a Campaign, so building needs you signed in.',
  buildYourNpcs:
    'Design NPCs and the encounters you run them in. Signed in, they are saved to your account as you go, ready to bring into a Campaign, so designing needs you signed in.',
  displayNameNotSaved: 'Your display name could not be saved. Try again.',
  accountNotDeleted: 'Your account could not be deleted. Try again.',
  signInToDownload: 'Sign in again to download your data.',
  dataNotGathered:
    'Your data couldn’t be gathered just now. Try Download my data again in a minute.',
  signInWithDiscord: 'Sign in'
})
