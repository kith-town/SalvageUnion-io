# Pull requests

The SalvageUnion.io specifics for the kithtown plugin's `open-pr` skill: the title check, the body's headings, its base branch, and how to open it with auto-merge on. The skill reads this page first and lets it win where they differ.

`main` squash-merges: the PR **title** becomes the commit subject the
changelog reads, and the PR **body** becomes the commit body, the decision
record (`git log --format='%h %s%n%b'`). Write both for that reader, not for
the review.

## Title

A conventional commit: `type(scope): description`, scope optional (several
scopes comma-separated), `!` for a breaking change. The one source of the
regex and the type list is the shared
[`pr-title.yml`](https://github.com/alxjrvs/ci/blob/v1/.github/workflows/pr-title.yml)
in alxjrvs/ci, which
[`.github/workflows/pr-title.yml`](../../.github/workflows/pr-title.yml) calls;
read it there rather than from memory. A title that does not match fails that
required check, and an edited title reruns it on its own: no push needed.

## Body

The headings of
[`.github/pull_request_template.md`](../../.github/pull_request_template.md),
in order, each short:

- **Summary** — what this PR does, in a sentence or two.
- **Why** — the problem or decision; cite the ADR or issue (`#123`).
- **What changed** — the change by area, not by file.
  Every PR into `main` is a release: this section, word for word and minus
  `Closes #N` lines, becomes the GitHub release notes when it merges, and the
  title's type numbers it (`feat` a minor, `!` a major, anything else a patch:
  `tools/release.ts`). Never bump a version by hand, and never update a branch
  only because another PR merged.
- **Verification** — what you ran (the tests you touched, a `bun run shot`) and what
  you looked at.
- **Follow-ups** — what is left. Ideas you did not build go here,
  not into the diff.

Delete a heading only when it would read "None" and add nothing. Never paste
tokens, secrets or environment values into a body: it is permanent history.

## Opening it

[Before you push](../../AGENTS.md#before-you-push) comes first: the tests you
touched, one review, the stamp. Push the branch, then open the PR **ready for
review**, never as a draft, against the base
`bun packages/gates/lib/baseBranch.ts` prints, and turn on auto-merge:

- **Locally:** `gh pr create --title … --body-file …`, then
  `gh pr merge <n> --auto --squash`.
- **Cloud session:** `gh` answers REST only, so `gh pr` gets 403. Use
  `gh api repos/{owner}/{repo}/pulls -f title=… -f head=… -f base=… -F body=@body.md`, then
  `gh api -X PUT repos/{owner}/{repo}/pulls/<n>/ccr/auto_merge -f merge_method=squash`.

Then subscribe the session to the PR (`subscribe_pr_activity`), unless whoever
asked for the PR says not to, and stop: only a failed check, a conflict or a
review needs you back.
