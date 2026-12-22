import { buildExportCopy } from '../../messages/build-export'
import { isRecord } from '../isRecord'
import type { ExportBundle } from '../schemas/exportBundle'
import { ExportBundleSchema } from '../schemas/exportBundle'

/**
 * A file that is not a backup this build can read. Its message is written for
 * the player — the file is theirs to fix — so `BackupMenu` shows it rather
 * than treating it as a defect.
 */
export class ImportRefused extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'ImportRefused'
  }
}

/** The account's own copy (Your account, Download my data): a record to keep, never an import. */
const isAccountCopy = (raw: unknown): boolean =>
  isRecord(raw) && !('schemaVersion' in raw) && 'exportedAt' in raw && !('entities' in raw)

/**
 * A raw JSON string as an ExportBundle. Throws an `ImportRefused` that says, in
 * one sentence, which file to choose; what was wrong with it is the `cause`.
 */
export function parseImportBundle(jsonText: string): ExportBundle {
  let raw: unknown
  try {
    raw = JSON.parse(jsonText)
  } catch (cause) {
    throw new ImportRefused(buildExportCopy('notABackup'), { cause })
  }
  if (isAccountCopy(raw)) throw new ImportRefused(buildExportCopy('accountCopy'))
  if (isRecord(raw) && typeof raw.schemaVersion === 'number' && raw.schemaVersion !== 2) {
    throw new ImportRefused(
      buildExportCopy(raw.schemaVersion < 2 ? 'backupTooOld' : 'backupTooNew')
    )
  }
  const result = ExportBundleSchema.safeParse(raw)
  if (!result.success) {
    throw new ImportRefused(buildExportCopy('notABackup'), { cause: result.error })
  }
  return result.data
}
