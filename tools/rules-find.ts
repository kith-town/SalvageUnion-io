/**
 * Rules lookup — `bun run rules:find <term>`. Searches the rules extract and
 * prints one line per hit, `Book p.N: …snippet…`, the page taken from the
 * extract's `<!-- page N -->` markers.
 *
 * It replaces grepping the extract by hand: `grep -C3 'Heat Cap'` returns
 * 40 KB, a line wrap hides a hit ("Heat\nCapacity": 11–19% of hits in an
 * audit), and every hit needs a second grep for its page marker.
 *
 *   bun run rules:find heat cap           the 2.0a books (Core Book, expansions)
 *                                         and Leyline's errata
 *   bun run rules:find heat cap --all     every extracted text, every edition
 *   bun run rules:find heat cap --raw     the content-stream layer, for a
 *                                         snippet that reads scrambled: the
 *                                         default layer interleaves columns
 *   bun run rules:find heat cap --limit=0 every hit (default: the first 40)
 *
 * The command is the Kith Framework's `kithtown rules find` (`runFind` in
 * `kithtown/rules`): matching case-insensitive and by prefix ("Heat Cap" finds
 * "Heat Capacity") across wraps and hyphens split by a column break, no hit
 * cited before a text's first page. Salvage Union brings which texts it
 * searches and what each is cited as: the reference data's `source` ("Core
 * Book"), so a hit's citation is the one a data row carries. Where the extract
 * lives: `findExtractDir` in `rulesExtract.ts`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BOOK_SPECS, pickLatest } from 'gates/lib/rulesBooks'
import type { SearchText } from 'kithtown/rules'
import { runFind } from 'kithtown/rules'
import { findExtractDir } from './rulesExtract'

export type Source = { label: string; file: string }

/** Leyline's changelog of corrections; it amends the books, so it is searched by default. */
const ERRATA = /errata/i

/** The kit narrows to these unless `--all`; `sources` does the picking. */
const CURRENT = '--only=2.0a,errata'

/**
 * The extract files to search, each with the label its hits cite. Default:
 * each book whose latest edition is 2.0a, labelled by book, then the errata.
 * `all`: every extracted text, labelled by file name.
 */
export function sources(files: string[], all: boolean): Source[] {
  if (all) return files.map((f) => ({ label: f.replace(/\.txt$/, ''), file: f }))
  const picked = pickLatest(files)
  return [
    ...BOOK_SPECS.flatMap((spec) =>
      (picked.get(spec) ?? [])
        .filter((f) => /\b2\.0a\b/.test(f))
        .map((file) => ({ label: spec.id, file }))
    ),
    ...files.filter((f) => ERRATA.test(f)).map((file) => ({ label: 'Errata', file })),
  ]
}

/** Each source's text from `layer`, or from the extract where the layer has no copy (the errata). */
function read(root: string, layer: string, searched: Source[]): SearchText[] {
  return searched.map(({ label, file }) => {
    const layered = join(layer, file)
    return { label, text: readFileSync(existsSync(layered) ? layered : join(root, file), 'utf8') }
  })
}

/**
 * The command: `args` as after the script, `findDir` where the extract is.
 * Prints the hits, the kit's summary and which file each book is; a bad
 * argument or a missing extract prints why and sets a failing exit code.
 */
export function main(
  args: readonly string[] = process.argv.slice(2),
  findDir: () => string | undefined = findExtractDir
): void {
  const dir = findDir()
  if (!dir) {
    console.error(
      'No rules extract. Locally: `bun run rules:extract` (needs the PDFs in rules/). Cloud: attach su-rules as a second repo.'
    )
    process.exitCode = 1
    return
  }
  let searched: Source[] = []
  const code = runFind(args.includes('--all') ? args : [...args, CURRENT], {
    dir,
    texts: (layer, { root, only }) => {
      const files = readdirSync(root).filter((f) => f.endsWith('.txt'))
      searched = sources(files, only === undefined)
      return read(root, layer, searched)
    },
  })
  process.exitCode = code
  if (code !== 0 || args.includes('--all')) return
  console.log(searched.map((s) => `${s.label} = ${s.file.replace(/\.txt$/, '')}`).join('; '))
}

if (import.meta.main) main()
