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
  notABackup:
    'That file is not a SalvageUnion.io backup. Choose one named salvageunion-backup, or a sheet you exported.',
  accountCopy:
    'That is the copy of your account data, which cannot be imported. Choose a file named salvageunion-backup, or a sheet you exported.',
  backupTooOld: 'That backup is from an older version of the site, which can no longer be read.',
  backupTooNew: 'That backup is from a newer version of the site. Reload this page and try again.',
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
  importNothingNew: 'Nothing added: the sheets in that backup are already here.',
  importLinksLeft:
    'Some assignments in it were not put back: those sheets are assigned to others, or are in different places, now.',
  importAlreadyHere:
    'Nothing added: everything in that backup is already here, and an import never changes a sheet you have. To bring back the backup’s version, delete yours first.',
  openImported: 'Open {name}',
  backups: 'Backups: import and export',
  backupsMenu: 'Backups'
})
