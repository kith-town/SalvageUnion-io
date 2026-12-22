/** The words of apps/web/src/components/shared: the message catalogue (ADR-054). */

import { messages } from './define'

export const sharedCopy = messages({
  savedWorkOnAccount:
    'Everything saved to your account is stored on the server and is not affected.',
  savedWorkOnAnAccount: 'Anything saved to an account is stored on the server and is not affected.',
  savedWorkSignedOut: 'Nothing is built without an account, so reloading loses nothing.',
  savedWorkUnknown: 'Anything already saved is not affected.',
  noPictureYet: 'No picture yet.',
  uploading: 'Uploading…',
  replace: 'Replace',
  uploadPhoto: 'Upload photo',
  removeSPhoto: 'Remove {name}’s photo',
  removing: 'Removing…',
  remove: 'Remove',
  referenceData: 'reference data',
  offline: 'Offline',
  offlineReadOnly: 'Offline · read-only',
  notConnectedYourGamesAre:
    'Not connected — your Campaigns are read-only until the connection returns',
  signInLapsed: 'You’ve been signed out. Sign in again to carry on.',
  signInAgain: 'Sign in',
  offlineGameGone: 'its Campaign has ended, or you are no longer in it',
  somethingWentWrong: 'Something went wrong',
  theAppHitAnUnexpected: 'The app hit an unexpected error. {savedWorkCopy}',
  tryAgain: 'Try again',
  copyDetails: 'Copy details',
  reportThis: 'Report it',
  opensInNewTab: '(opens in a new tab)',
  crashIssueTitle: 'Report: the app hit an error on {route}',
  crashIssueBody: 'What I was doing:\n\n\n{details}',
  thisPageHitAnError: 'This page hit an error',
  somethingOnThisPageDid: 'Something on this page did not load. {savedWorkCopy}',
  trainingBay: 'Training Bay',
  checkThisEdit: 'Check this edit?',
  advisoryRuleWarningsForThis: 'Advisory rule warnings for this edit. Saving is always allowed.',
  thisEditIsLegalTo:
    'This edit is legal to make — the rules just flag it. Save anyway, or go back and change it.',
  cancel: 'Cancel',
  saveAnyway: 'Save anyway',
  view: 'View',
  view2: 'View {name}',
  unassign: 'Unassign',
  unassign2: 'Unassign {name}',
  readOnlyUpdating: 'Read-only — updating',

  writeBlockedSettling: 'Still signing in — that change was not saved. Try again in a moment.',
  writeUnanswered:
    'The connection dropped before an answer came. That may or may not have gone through: check before you try again.',
  writeBlockedOffline: 'That change was not saved: your Campaigns are read-only for now.',
  writeBlockedSignedOut: 'Sign in to build and edit — nothing is saved without an account.',
  writeBlockedOutdated:
    'The app has been updated — that change was not saved. Reloading onto the new version.',
  photoNotSaved: 'The photo could not be saved. Try again.',
  photoNotRemoved: 'The photo could not be removed. Try again.',
  replaceSPhoto: 'Replace {name}’s photo',
  uploadSPhoto: 'Upload {name}’s photo',
  thePage: 'the page'
})
