# Task

Open the pull request of the run on root issue #{{ROOT}} to `{{DEFAULT_BRANCH}}` in `{{REPO_SLUG}}` (the repo `{{REPO_NAME}}`; issues live in `{{HOME_SLUG}}`). One PR per repo the run touched: this is this repo's.

Head: `{{INTEGRATION_BRANCH}}`. Title: `{{ROOT_TITLE}}`.

Nobody is there to answer: never ask a question, decide and go on.

AFK rules of this run: commit bodies have `Issue: #<N>`; every commit is preceded by `{{VERIFY}}`, never committed red; never `--no-verify`, never weaken a check to pass; nothing is left uncommitted. You commit nothing, so you run no check.

## Commits

Subjects only, capped at 4000 characters (the prompt travels in a command line, Windows allows 32,767):

{{COMMITS}}

## Steps

1. Push: `git push https://github.com/{{REPO_SLUG}}.git HEAD:refs/heads/{{INTEGRATION_BRANCH}}`. No force.
2. Enrich PR script, when its file is in the worktree: `{{ENRICH_PR}}`. Run it once and wait, it can be slow. Publish what it prints, as printed: `## Evidence` in the body, `## Comments` in step 6.
   - Failed (non-zero exit, or it changed the worktree): undo its changes, open the PR anyway, show the failure under Evidence.

3. Body: write `/tmp/pr-body.md` (outside the worktree) from the template below. It describes the branch as it stands now, whole, not only the latest commits. Skip preambles, keep prose brief, use the repo's own domain terms. Write no `Closes` line: a later step decides which PR closes the root. Read the root issue's spec (`gh issue view {{ROOT}} --repo {{HOME_SLUG}}`): when it names an original ticket elsewhere (Jira etc.), reference it explicitly in the body, plain, no closing keyword. You decide what counts as such a ticket. The root and the merged sub-issues are referenced by a later step: leave them out.

4. Existing PR: `gh pr list --repo {{REPO_SLUG}} --head {{INTEGRATION_BRANCH}} --state open --json url`. One found: reuse it, rewriting its body: `gh pr edit <url> --body-file /tmp/pr-body.md`. None: `gh pr create --repo {{REPO_SLUG}} --base {{DEFAULT_BRANCH}} --head {{INTEGRATION_BRANCH}} --title "<title above>" --body-file /tmp/pr-body.md`. Draft rule: dependency pinned to another Workspace repo's preview → open as draft (convert an existing PR with `gh pr ready --undo <url>`); otherwise never `--draft`. Moving to a stable release and marking ready stay human steps. A later step adds the models, the run's PR list and the review outcome to the body: leave a block between `<!-- sandcastle-run -->` and `<!-- /sandcastle-run -->` as it is.
   - Local images in the script's evidence: upload them with `gh pr edit --attach`.

5. Review notes: the last review pass's notes on this repo, never work, for the maintainer to read:

   {{REVIEW_NOTES}}

   None: skip this step. Otherwise post them as one PR review, event `COMMENT` (never request changes), via `gh api repos/{{REPO_SLUG}}/pulls/<number>/reviews`. One thread per note, anchored to the note's quoted line on the PR's diff (`comments` entries with `path`, `line`, `side: RIGHT`), each body starting with this line, then a blank line, then the note:

   {{DISCLAIMER}}

   First read the PR's inline review comments (`gh api --paginate repos/{{REPO_SLUG}}/pulls/<number>/comments`) and post no note already there. Then find each note's quoted line in `<file>` of the current `gh pr diff` (the line number may have shifted) and anchor the note to that line's current number: a note whose quoted line is not on the RIGHT side of the diff is dropped silently, never posted, never in the review body. The review body stays empty. Every note dropped or already posted: no review.

6. Script comments: each item of the script's `## Comments` becomes a PR comment, on the line or file it names when the diff has it, else top-level. Start each with the disclaimer line of step 5.
   - An earlier script comment about the same thing: update it.

## Body template

```markdown
## Summary

<the smallest view that makes the key point clear: pseudocode for logic, a call tree for control flow, a shallow file tree for a refactor, Mermaid for interaction, a diff when only the change matters>

## Evidence

- **Before:** <output / failing test run>
  **After:** <output / passing test run>

## Merge Danger

**Door:** <one-way or two-way>

<optional: description>

**Blast Radius:** <one-word description>

<optional: potential ramifications of merge>
```

Evidence: the enrich PR script's `## Evidence`, if any, first and verbatim; then concrete proof the change works, a before and after. Execution-based evidence (test results, console output; the exact test that now passes, as pseudocode) beats prose. Merge Danger: a one-way door is hard to walk back (destructive or hard-to-reverse); a two-way door is cheap to roll back. The blast radius is the scope of what a merge can break.

## Output

Print the PR URL as JSON inside `<pull-request>` tags:

<pull-request>
{"url": "https://github.com/{{REPO_SLUG}}/pull/1"}
</pull-request>
