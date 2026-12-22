/** The words of apps/web/src/build/export: the message catalogue (ADR-054). */

import { messages } from './define'

export const buildExportCopy = messages({
  backupDownloaded: 'Backup downloaded.',
  exportAll: 'Export all',
  exported: 'Exported {name}.',
  export: 'Export',
  exportWith: 'Export {name} and {mech}',
  exportedWith: 'Exported {name} and {mech}.',
  exportedToFoundry: 'Exported {name}. In Foundry, make an empty {kind} and choose Import Data.',
  exportToFoundry: 'Export to Foundry',
  import: 'Import…',
  importFailed:
    'The import did not finish. Some of it may be here already, and trying again adds another copy: look before you do.',
  backupFailed: 'The backup could not be downloaded. Try again.',
  importCompleteOne: 'Import complete: {count} sheet added.',
  importCompleteMany: 'Import complete: {count} sheets added.',
  importAlreadyHere: 'Nothing to import: every sheet in that backup is already here.',
  openImported: 'Open {name}',
  backups: 'Backups: import and export',
  backupsMenu: 'Backups'
})
