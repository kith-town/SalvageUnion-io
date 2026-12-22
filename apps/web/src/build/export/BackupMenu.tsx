/**
 * BackupMenu — the Training Bay band's **Backups** menu, named in words (the
 * wizard says "Backups in the Training Bay loads it", r4 E20): **Import…** (a JSON export
 * bundle, merged into the store under fresh ids) and **Export all** (your own
 * units, `ownUnits`, never a crewmate's the device holds for Play, as one
 * dated backup file). Two rare acts behind one control, so the band's line
 * is the page's name.
 *
 * What an import added is a toast that opens the first sheet it added (r5
 * C12); why a file was refused, or a download failed, goes to the caller's
 * status line (`onResult`; null clears it) and a toast. The file input resets after each
 * import, so the same file can be chosen again after a partial failure.
 */

import { sheetPath } from 'game-domain/entityKinds'
import { useRef } from 'react'
import { HeaderMenu, toast } from '../../components/index'
import { useGo } from '../../components/shared/useGo'
import { useMyPerson } from '../../lib/auth/session'
import { useServerAction } from '../../lib/connection/useServerAction'
import { madeToast } from '../../lib/copiedToast'
import { buildExportBundle } from '../../lib/export/buildExportBundle'
import { downloadJson } from '../../lib/export/downloadJson'
import type { MergeSummary } from '../../lib/export/mergeImport'
import { mergeImport } from '../../lib/export/mergeImport'
import { ImportRefused, parseImportBundle } from '../../lib/export/parseImportBundle'
import { buildExportCopy } from '../../messages/build-export'
import { ownUnits, useUnits } from '../../replica/units'

/**
 * What an import says as it lands (r4 E20): how many sheets, NPCs and Patterns
 * it added (and the links it put back, where it added no sheet or NPC), that what was here already stayed as it is, and where it added
 * nothing for that reason, how to bring the backup's version back.
 */
function importToast(summary: MergeSummary): string {
  const { created, skippedDuplicates, linksLeft } = summary
  const sheets = created.pilots + created.mechs + created.crawlers
  const npcs = created.npcs + created.encounterNpcs
  const patterns = created.mechPatterns
  // Links that come with a new sheet or NPC go unsaid.
  const links = sheets + npcs === 0 ? created.softLinks : 0
  const made = sheets + npcs + patterns + links
  const left = linksLeft > 0 ? [buildExportCopy('importLinksLeft')] : []
  if (made === 0 && skippedDuplicates > 0)
    return left.length > 0
      ? [buildExportCopy('importNothingNew'), ...left].join(' ')
      : buildExportCopy('importAlreadyHere')
  const added = [
    ...(sheets > 0 || made === 0
      ? [buildExportCopy(sheets === 1 ? 'oneSheet' : 'manySheets', { count: sheets })]
      : []),
    ...(npcs > 0 ? [buildExportCopy(npcs === 1 ? 'oneNpc' : 'manyNpcs', { count: npcs })] : []),
    ...(patterns > 0
      ? [buildExportCopy(patterns === 1 ? 'onePattern' : 'manyPatterns', { count: patterns })]
      : []),
    ...(links > 0 ? [buildExportCopy(links === 1 ? 'oneLink' : 'manyLinks', { count: links })] : [])
  ].join(', ')
  const said = buildExportCopy('importComplete', { added })
  const here = skippedDuplicates > 0 ? [buildExportCopy('importSomeHere')] : []
  return [said, ...here, ...left].join(' ')
}

const IMPORT_PLAYER_ERRORS = [ImportRefused]

type BackupMenuProps = {
  /** Offer Import: only a session that can write. */
  canImport: boolean
  /** The result line (or null to clear it), for the caller's status line. */
  onResult: (message: string | null) => void
}

export function BackupMenu({ canImport, onResult }: BackupMenuProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const go = useGo()
  const me = useMyPerson()

  const importFile = useServerAction(
    async (file: File) => mergeImport(parseImportBundle(await file.text()), useUnits.getState()),
    {
      failure: buildExportCopy('importFailed'),
      // A file that is not a backup is the player's to fix, and its reason is
      // written for them.
      playerErrors: IMPORT_PLAYER_ERRORS
    }
  )
  const exportAll = useServerAction(
    async () => {
      const bundle = await buildExportBundle(ownUnits(me))
      const date = new Date().toISOString().slice(0, 10)
      downloadJson(`salvageunion-backup-${date}.json`, bundle)
    },
    { failure: buildExportCopy('backupFailed') }
  )
  const busy = importFile.pending || exportAll.pending

  function refuse(message: string) {
    onResult(message)
    toast.error(message)
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    onResult(null)
    const result = await importFile.run(file)
    // Reset the input so the same file can be chosen again.
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (!result.ok) return refuse(result.error)
    const merged = result.value
    const said = importToast(merged)
    // The result is the toast (r5 C12), with the way to the first sheet it
    // added; the status line is for a refusal.
    const { first } = merged
    if (!first) {
      toast.success(said)
      return
    }
    madeToast(
      said,
      buildExportCopy('openImported', { name: first.name }),
      {
        href: sheetPath(first.type, first.id),
        exists: () => useUnits.getState().get(first.type, first.id) !== null
      },
      go
    )
  }

  async function handleExportAll() {
    onResult(null)
    const result = await exportAll.run()
    if (result.ok) toast.success(buildExportCopy('backupDownloaded'))
    else refuse(result.error)
  }

  return (
    <>
      <HeaderMenu
        variant="button"
        size="compact"
        trigger={buildExportCopy('backupsMenu')}
        label={buildExportCopy('backups')}
        disabled={busy}
        sections={[
          [
            ...(canImport
              ? [
                  {
                    id: 'import',
                    label: buildExportCopy('import'),
                    onSelect: () => fileInputRef.current?.click()
                  }
                ]
              : []),
            {
              id: 'export-all',
              label: buildExportCopy('exportAll'),
              onSelect: () => void handleExportAll()
            }
          ]
        ]}
      />
      {canImport && (
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="su-sr-only"
          aria-hidden="true"
          tabIndex={-1}
          onChange={e => void handleFileChange(e)}
        />
      )}
    </>
  )
}
