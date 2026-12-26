import type { LedgerColumn } from '../../components/index'
import { buildSheetCopy } from '../../messages/build-sheet'

/** The columns of a crawler's lists: its Bays, its weapons, its Type. */
export const BAY_COLUMNS: readonly LedgerColumn[] = [
  { key: 'lead', label: buildSheetCopy('crewLeadColumn'), kind: 'text', phone: true },
  { key: 'keepsake', label: buildSheetCopy('keepsake'), kind: 'text' },
  { key: 'motto', label: buildSheetCopy('motto'), kind: 'text' },
  { key: 'hp', label: buildSheetCopy('hp'), phone: true }
]

export const WEAPON_COLUMNS: readonly LedgerColumn[] = [
  { key: 'range', label: buildSheetCopy('range'), phone: true },
  { key: 'damage', label: buildSheetCopy('damage'), phone: true }
]

export const TYPE_COLUMNS: readonly LedgerColumn[] = [
  { key: 'hp', label: buildSheetCopy('hp'), phone: true }
]
