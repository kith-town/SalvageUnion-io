/** Where a Change Log line came from, read off its write's `source`. */

import {
  LIVE_SHEET_MANUAL,
  SHEET_FITTED,
  SHEET_REDO_SOURCE,
  SHEET_STORED,
  SHEET_UNDO_SOURCE
} from '../../replica/provenance'
import { readSource } from '../../rooms/ops'
import type { LogChange } from './changeLog.model'

type Origin = Pick<LogChange, 'from' | 'did' | 'reverses' | 'stored' | 'halved' | 'gmEdit'>

/**
 * A write's surface and what it was for, from its `source`: `play` or
 * `downtime`, then the action's name after a colon where the write gave one
 * (`sourceOf`, `replica/provenance.ts`).
 */
export function origin(stored: string): Origin {
  const { source, gmEdit } = readSource(stored)
  return gmEdit ? { ...madeBy(source), gmEdit } : madeBy(source)
}

function madeBy(source: string): Origin {
  const at = source.indexOf(':')
  const surface = at === -1 ? source : source.slice(0, at)
  if ((surface === SHEET_UNDO_SOURCE || surface === SHEET_REDO_SOURCE) && at !== -1) {
    return { reverses: { id: source.slice(at + 1), again: surface === SHEET_REDO_SOURCE } }
  }
  if (surface === SHEET_STORED.source) return { stored: true }
  if (surface === SHEET_FITTED.source) return { halved: true }
  const did = at === -1 ? '' : source.slice(at + 1).trim()
  // A sheet edit for something it names (`liveSheetFor`): what, not where (r5 C9).
  if (surface === LIVE_SHEET_MANUAL.source) return did === '' ? {} : { did }
  if (surface !== 'play' && surface !== 'downtime') return {}
  return did === '' ? { from: surface } : { from: surface, did }
}
