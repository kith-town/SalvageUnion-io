/**
 * The account hint, read before the first paint: an inline script in every
 * reference page's head that marks `<html>` signed in and names the account as
 * a CSS string, so the bar draws the account's place (`AccountHold`) instead
 * of Sign in, and nothing in it moves when the menu's island mounts.
 *
 * It answers as `readAccountHint` does (`__tests__/accountHintScript.test.ts`
 * holds the two equal); a module could not run in time. The build hashes it
 * into the CSP.
 */

import { compositionsCopy } from '../messages/components-compositions'
import { ACCOUNT_HINT_KEY, STORED_SESSION_KEY } from './accountHint'
import { SESSION_ATTRIBUTE, SIGNED_IN_ATTRIBUTE } from './accountState'
import { scriptLiteral } from './scriptLiteral'

/** The signed-in reader's name, a quoted CSS string on `<html>`. */
export const ACCOUNT_NAME_PROPERTY = '--su-account-name'

export const ACCOUNT_HINT_SCRIPT = [
  '(function(){try{',
  'var r=document.documentElement,s=localStorage;',
  `if(!s.getItem(${scriptLiteral(STORED_SESSION_KEY)}))return;`,
  `r.setAttribute(${scriptLiteral(SESSION_ATTRIBUTE)},"");`,
  `var h=s.getItem(${scriptLiteral(ACCOUNT_HINT_KEY)});if(h===null)return;`,
  'h=JSON.parse(h);if(typeof h!=="object"||h===null)return;',
  `var n=typeof h.name==="string"&&h.name||${scriptLiteral(compositionsCopy('account'))};`,
  `r.setAttribute(${scriptLiteral(SIGNED_IN_ATTRIBUTE)},"");`,
  'var b=String.fromCharCode(92),q=n.replace(/[^]/g,function(c){var i=c.charCodeAt(0);return i<32||i===34||i===92?b+i.toString(16)+" ":c});',
  `r.style.setProperty(${scriptLiteral(ACCOUNT_NAME_PROPERTY)},'"'+q+'"')`,
  '}catch(e){}})()'
].join('')
