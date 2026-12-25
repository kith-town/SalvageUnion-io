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
    'The import didn’t finish. Check what’s here before you try again, or you’ll get duplicates.',
  notABackup: 'That isn’t a SalvageUnion.io backup. Look for a file named salvageunion-backup.',
  accountCopy:
    'That’s your account data, and you can’t import it. Look for a file named salvageunion-backup.',
  backupTooOld: 'That backup is too old to read.',
  backupTooNew: 'That backup is from a newer version. Reload and try again.',
  backupFailed: 'The backup could not be downloaded. Try again.',
  importComplete: 'Import complete: {added} added.',
  importSomeHere: 'What was already here stayed as it is.',
  oneSheet: '{count} sheet',
  manySheets: '{count} sheets',
  oneNpc: '{count} NPC',
  manyNpcs: '{count} NPCs',
  onePattern: '{count} Pattern',
  manyPatterns: '{count} Patterns',
  oneLink: '{count} link between sheets',
  manyLinks: '{count} links between sheets',
  importNothingNew: 'Nothing added. It’s all here already.',
  importLinksLeft:
    'Some assignments weren’t restored, because those sheets have moved or been reassigned.',
  importAlreadyHere:
    'Nothing added. It’s all here already. To go back to the backup’s version, delete yours first.',
  openImported: 'Open {name}',
  backups: 'Backups: import and export',
  backupsMenu: 'Backups'
})
