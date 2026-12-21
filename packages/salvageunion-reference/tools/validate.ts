#!/usr/bin/env tsx

/**
 * Unified validation runner.
 *
 * One shared data-load pass over the ~1.3MB `data/*.json` corpus, fed to all
 * 13 checks:
 *
 *   - ids              (datasetChecks.ts, on the kit's findDuplicateIds)
 *   - duplicate-keys   (datasetChecks.ts, the kit's — reads the raw text)
 *   - self-citations   (datasetChecks.ts, the kit's)
 *   - slugs            (datasetChecks.ts, the kit's findSlugCollisions)
 *   - references       (validateReferencesLogic.ts)
 *   - actions          (validateActionReferencesLogic.ts)
 *   - action-backrefs  (validateActionBackrefsLogic.ts)
 *   - orphans          (validateOrphansLogic.ts)
 *   - content-dupes    (validateContentDupesLogic.ts)
 *   - play-tags        (validatePlayTagsLogic.ts)
 *   - sources          (validateSourcesLogic.ts)
 *   - traits           (validateTraitsLogic.ts)
 *   - parity           (validateParityLogic.ts)
 *
 * Every check's detection logic lives in its own module (`*Logic.ts`, or the
 * Kith Framework's, set up in `datasetChecks.ts`), which is where its tests live too. This file is the ONLY command-line entry: it loads
 * the corpus once and prints one report format; `--only` picks checks.
 *
 * Usage:
 *   bun tools/validate.ts                      # run all checks, structured report
 *   bun tools/validate.ts --only=ids,slugs     # run just these checks
 *
 * It reports and never writes: `tools/edit-data.ts` is the one writer of
 * `data/*.json`, and `edit-data add` mints a missing `id`.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Diagnostic } from 'kithtown'
import { groupByCheck, selectChecks } from 'kithtown'
import { SourceSchema } from '../lib/schemas/enums'
import { duplicateKeysCheck, idsCheck, selfCitationsCheck, slugsCheck } from './datasetChecks'
import type { DataBag } from './loadData'
import { dataDir, listDataFiles, loadAllDataFiles } from './loadData'
import type { CheckId } from './selectChecks'
import { CHECK_IDS } from './selectChecks'
import { runActionBackrefCheck } from './validateActionBackrefsLogic'
import { findActionReferenceErrors } from './validateActionReferencesLogic'
import { runContentDupeCheck } from './validateContentDupesLogic'
import { runOrphanCheck } from './validateOrphansLogic'
import { auditParity, KNOWN_UNRESOLVED, unresolvedFindings } from './validateParityLogic'
import { runPlayTagCheck } from './validatePlayTagsLogic'
import { findReferenceErrors } from './validateReferencesLogic'
import { findSourceIssues } from './validateSourcesLogic'
import { findTraitIssues } from './validateTraitsLogic'

// ─── per-check adapters: native result shape -> Diagnostic[] ───────────────

/** A key spelled twice in one object: the parsed bag cannot show it, so this reads the raw text. */
function duplicateKeysCheckOfFiles(): Diagnostic[] {
  return duplicateKeysCheck(
    listDataFiles().map((file) => [file, readFileSync(join(dataDir, file), 'utf-8')] as const)
  )
}

function referencesCheck(data: DataBag): Diagnostic[] {
  return findReferenceErrors(data).map((e) => ({
    check: 'references',
    file: e.file,
    path: `"${e.entityName}".${e.field}`,
    message: `${e.message} (referenced "${e.referencedName}")`,
  }))
}

function actionReferencesCheck(data: DataBag): Diagnostic[] {
  return findActionReferenceErrors(data).map((e) => ({
    check: 'actions',
    file: e.file,
    path: `"${e.entityName}".${e.field}`,
    message: e.suggestion ? `${e.message} — ${e.suggestion}` : e.message,
  }))
}

function actionBackrefsCheck(data: DataBag): Diagnostic[] {
  return runActionBackrefCheck(data).map((v) => ({
    check: 'action-backrefs',
    file: `${v.source}.json`,
    path: `"${v.actionName}"`,
    message: `Namesake action${v.actionType ? ` (${v.actionType})` : ''} exists in ${v.source}.json but is not referenced by that entity's actions[] — add "${v.actionName}" to it (or rename if coincidental)`,
  }))
}

function orphansCheck(data: DataBag): Diagnostic[] {
  const { unexpected, staleAllowlist } = runOrphanCheck(data)
  const diagnostics: Diagnostic[] = []

  for (const orphan of unexpected) {
    diagnostics.push({
      check: 'orphans',
      file: orphan.file,
      path: `"${orphan.name}"`,
      message:
        'Orphaned entity — not referenced by any other entity. Wire it into a pattern/loadout, ' +
        'or add it to INTENTIONAL_ORPHANS in validateOrphansLogic.ts with a documented reason.',
    })
  }

  for (const entry of staleAllowlist) {
    diagnostics.push({
      check: 'orphans',
      file: entry.file,
      path: `"${entry.name}"`,
      message:
        'Stale INTENTIONAL_ORPHANS entry in validateOrphansLogic.ts — no longer orphaned ' +
        '(referenced, renamed, or removed). Remove it so it cannot mask a future orphan of the same name.',
    })
  }

  return diagnostics
}

/**
 * Intra-record content duplication: a paragraph that repeats another paragraph
 * of the same record, or an un-split blob sitting alongside the split version
 * of the same prose. Renders the text twice on the entity card.
 */
function contentDupesCheck(data: DataBag): Diagnostic[] {
  return runContentDupeCheck(data).map((dupe) => ({
    check: 'content-dupes',
    file: dupe.file,
    path: `"${dupe.record}" content[${dupe.paragraph}]`,
    message:
      `${
        dupe.kind === 'exact'
          ? `Repeats paragraph ${dupe.duplicateOf} verbatim`
          : `Fully contains paragraph ${dupe.duplicateOf}`
      } — the card renders this prose twice. Remove the redundant paragraph, or trim ` +
      `the containing one to the text that is genuinely its own: "${dupe.excerpt}"`,
  }))
}

/** A Play tag whose words are not in its block once, or that overlaps another (R65). */
function playTagsCheck(data: DataBag): Diagnostic[] {
  return runPlayTagCheck(data).map((issue) => ({
    check: 'play-tags',
    file: issue.file,
    path: `"${issue.record}" content[${issue.block}].notInPlay`,
    message: `${issue.detail}. Copy the words exactly from the block's value, or drop the tag`,
  }))
}

/** Every cited source is one book record with a store link, and every book is a cited source. */
function sourcesCheck(data: DataBag): Diagnostic[] {
  return findSourceIssues(SourceSchema.options, data['sources.json'] ?? []).map((issue) => ({
    check: 'sources',
    file: 'sources.json',
    path: `"${issue.book}"`,
    message: `${issue.detail}. Keep SourceSchema (lib/schemas/enums.ts) and sources.json one list`,
  }))
}

function traitsCheck(data: DataBag): Diagnostic[] {
  return findTraitIssues(data).map((issue) => ({
    check: 'traits',
    file: issue.file,
    path: `"${issue.entity}" [${issue.kind}]`,
    message: issue.detail,
  }))
}

/**
 * Rules parity (ADR-029 §5): every stated mechanical change is encoded or
 * reasoned. Known-unresolved records are tolerated so the gate can land while
 * the backlog burns down; a NEW one fails, and a stale known entry fails too.
 */
function parityCheck(data: DataBag): Diagnostic[] {
  const unresolved = unresolvedFindings(auditParity(data as never))
  const diagnostics: Diagnostic[] = unresolved
    .filter((f) => !KNOWN_UNRESOLVED.includes(f.record))
    .map((f) => ({
      check: 'parity',
      file: f.schema,
      path: `"${f.record}" [${f.klass}]`,
      message: `states a mechanical change that is neither encoded nor exempt: "${f.sentence}"`,
    }))
  for (const name of KNOWN_UNRESOLVED) {
    if (!unresolved.some((f) => f.record === name)) {
      diagnostics.push({
        check: 'parity',
        file: 'tools/validateParityLogic.ts',
        path: `KNOWN_UNRESOLVED "${name}"`,
        message: 'stale entry — now encoded or gone; remove it so the list keeps burning down',
      })
    }
  }
  return diagnostics
}

// ─── runner ──────────────────────────────────────────────────────────────

type CheckDefinition = {
  id: CheckId
  label: string
  run: (data: DataBag) => Diagnostic[]
}

// A Record, so a check id added to CHECK_IDS without an entry here fails typecheck.
const CHECK_TABLE: Record<CheckId, Omit<CheckDefinition, 'id'>> = {
  ids: { label: 'Unique IDs', run: idsCheck },
  'duplicate-keys': { label: 'Duplicate JSON keys', run: duplicateKeysCheckOfFiles },
  'self-citations': { label: 'Self-repeating additional sources', run: selfCitationsCheck },
  slugs: { label: 'Slug uniqueness', run: slugsCheck },
  references: { label: 'Cross-references', run: referencesCheck },
  actions: { label: 'Action references', run: actionReferencesCheck },
  'action-backrefs': { label: 'Namesake action back-references', run: actionBackrefsCheck },
  orphans: { label: 'Orphan detection', run: orphansCheck },
  'content-dupes': { label: 'Duplicated record content', run: contentDupesCheck },
  'play-tags': { label: 'Play tags', run: playTagsCheck },
  sources: { label: 'Source books', run: sourcesCheck },
  traits: { label: 'Trait data', run: traitsCheck },
  parity: { label: 'Rules parity', run: parityCheck },
}

const CHECKS: CheckDefinition[] = CHECK_IDS.map((id) => ({ id, ...CHECK_TABLE[id] }))

function printReport(diagnostics: Diagnostic[]): void {
  console.log(`\n${'='.repeat(80)}`)

  if (diagnostics.length === 0) {
    console.log('✅ All validations passed!')
    return
  }

  const grouped = groupByCheck(diagnostics)
  console.log(`❌ Found ${diagnostics.length} issue(s) across ${grouped.size} check(s):`)

  for (const [checkId, diags] of grouped) {
    console.log(`\n[${checkId}] ${diags.length} issue(s):`)
    for (const d of diags) {
      console.log(`  ${d.file} :: ${d.path}`)
      console.log(`    ${d.message}`)
    }
  }

  console.log(`\nTotal: ${diagnostics.length} issue(s) across ${grouped.size} check(s)`)
}

function main(): void {
  const argv = process.argv.slice(2)
  let checks: CheckDefinition[]
  try {
    checks = selectChecks(CHECKS, argv)
  } catch (error) {
    console.error(`✗ ${(error as Error).message}`)
    process.exit(2)
  }

  // Single shared load: every check below reads from this one in-memory bag
  // instead of independently re-reading data/*.json.
  const data = loadAllDataFiles()

  const allDiagnostics: Diagnostic[] = []
  for (const check of checks) {
    const diagnostics = check.run(data)
    allDiagnostics.push(...diagnostics)
    const status = diagnostics.length === 0 ? '✅' : '❌'
    console.log(
      `${status} ${check.label} (${check.id}): ${
        diagnostics.length === 0 ? 'passed' : `${diagnostics.length} issue(s)`
      }`
    )
  }

  printReport(allDiagnostics)

  process.exit(allDiagnostics.length === 0 ? 0 : 1)
}

if (import.meta.main) {
  main()
}
