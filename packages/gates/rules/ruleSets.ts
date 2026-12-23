/**
 * Every rule set `tools/check-rule-sets.ts` runs, in launch order.
 */

import type { RuleSet } from '../lib/ruleEngine'
import { chromeLaws } from './chrome'
import { chromeTokens } from './chromeTokens'
import { classPrefix } from './classPrefix'
import { controlLaws } from './controls'
import { copyTerms } from './copyTerms'
import { designTokens } from './designTokens'
import { entityNesting } from './entityNesting'
import { hierarchy } from './hierarchy'
import { noImportant } from './noImportant'
import { selectMode } from './selectMode'
import { splitPages } from './splitPages'
import { srdCss } from './srdCss'
import { stylingOwnership } from './stylingOwnership'
import { toneGround } from './toneGround'
import { uiStrings } from './uiStrings'

export const RULE_SETS: readonly RuleSet[] = [
  designTokens,
  chromeTokens,
  stylingOwnership,
  srdCss,
  toneGround,
  classPrefix,
  noImportant,
  entityNesting,
  chromeLaws,
  selectMode,
  controlLaws,
  hierarchy,
  splitPages,
  copyTerms,
  uiStrings
]
