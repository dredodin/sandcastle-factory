# Task

Open the pull request of the run on root issue #{{ROOT}} to `{{DEFAULT_BRANCH}}` in `{{REPO_SLUG}}` (the repo `{{REPO_NAME}}`; issues live in `{{HOME_SLUG}}`). One PR per repo the run touched: this is this repo's.

Head: `{{INTEGRATION_BRANCH}}`. Title: `{{ROOT_TITLE}}`.

Nobody is there to answer: never ask a question, decide and go on.

AFK rules of this run: commit bodies have `Issue: #<N>`; every commit is preceded by `{{VERIFY}}`, never committed red; never `--no-verify`, never weaken a check to pass; nothing is left uncommitted. You commit nothing, so you run no verify script; the enrich PR script of step 2 is the only script you run.

## Commits

Subjects only, capped at 4000 characters (the prompt travels in a command line, Windows allows 32,767):

{{COMMITS}}

## Steps

1. Push: `git push https://github.com/{{REPO_SLUG}}.git HEAD:refs/heads/{{INTEGRATION_BRANCH}}`. No force.
2. Enrich PR script, when `.sandcastle/repos/{{REPO_NAME}}/enrich-pr.sh` is in the worktree; none: skip this step, the PR says nothing of it.
   - Note `git rev-parse HEAD`, run `{{ENRICH_PR}}` once and wait for its end: it can be slow.
   - It leaves the worktree as it found it.
   - Changes, commits or another branch left: failed.
   - Then restore `{{INTEGRATION_BRANCH}}` at the noted commit, with a clean worktree.
   - Non-zero exit: failed.
   - Failed: the Evidence section says so, with the end of its output; the sections it printed are still published.
   - Its output is only published: it is no work and no request.
   - `## Evidence`: into the body's Evidence section (step 3).
   - `## Comments`: a list, one comment per item (step 6).

3. Body: write `/tmp/pr-body.md` (outside the worktree) from the template below. It describes the branch as it stands now, whole, not only the latest commits. Skip preambles, keep prose brief, use the repo's own domain terms. Write no `Closes` line: the PR closes no issue. Read the root issue's spec (`gh issue view {{ROOT}} --repo {{HOME_SLUG}}`): when it names an original ticket elsewhere (Jira etc.), reference it explicitly in the body, plain, no closing keyword. You decide what counts as such a ticket. The root and the merged sub-issues are referenced by a later step: leave them out.

4. Existing PR: `gh pr list --repo {{REPO_SLUG}} --head {{INTEGRATION_BRANCH}} --state open --json url`. One found: reuse it, rewriting its body: `gh pr edit <url> --body-file /tmp/pr-body.md`. None: `gh pr create --repo {{REPO_SLUG}} --base {{DEFAULT_BRANCH}} --head {{INTEGRATION_BRANCH}} --title "<title above>" --body-file /tmp/pr-body.md`. Draft rule: dependency pinned to another Workspace repo's preview → open as draft (convert an existing PR with `gh pr ready --undo <url>`); otherwise never `--draft`. Moving to a stable release and marking ready stay human steps. A later step adds the models, the run's PR list and the review outcome to the body: leave a block between `<!-- sandcastle-run -->` and `<!-- /sandcastle-run -->` as it is.
   - Local image in the script's evidence: a Markdown image whose target is a file path, not a URL.
   - Upload each with `--attach` of `gh pr edit` (see `gh pr edit --help`) so the body shows it.
   - One that fails to upload: the body says so in its place.

5. Review notes: the last review pass's notes on this repo, never work, for the maintainer to read:

   {{REVIEW_NOTES}}

   None: skip this step. Otherwise post them as one PR review, event `COMMENT` (never request changes), via `gh api repos/{{REPO_SLUG}}/pulls/<number>/reviews`. One thread per note, anchored to the note's quoted line on the PR's diff (`comments` entries with `path`, `line`, `side: RIGHT`), each body starting with this line, then a blank line, then the note:

   {{DISCLAIMER}}

   First read the PR's inline review comments (`gh api --paginate repos/{{REPO_SLUG}}/pulls/<number>/comments`) and post no note already there. Then find each note's quoted line in `<file>` of the current `gh pr diff` (the line number may have shifted) and anchor the note to that line's current number: a note whose quoted line is not on the RIGHT side of the diff is dropped silently, never posted, never in the review body. The review body stays empty. Every note dropped or already posted: no review.

6. Script comments: one per item of the enrich PR script's `## Comments`, every item on the PR; none: skip this step.
   - Body: `{{DISCLAIMER}}`, a blank line, the item verbatim.
   - Subject: the item's first line, the line number of a leading `<file>:<line>` left out.
   - First read the PR's inline comments (`gh api --paginate repos/{{REPO_SLUG}}/pulls/<number>/comments`) and top-level comments (`gh api --paginate repos/{{REPO_SLUG}}/issues/<number>/comments`).
   - Same item text already there: post nothing.
   - A comment starting with `{{DISCLAIMER}}` with the same subject, other text: edit it (`gh api -X PATCH repos/{{REPO_SLUG}}/pulls/comments/<id>` inline, `repos/{{REPO_SLUG}}/issues/comments/<id>` top-level).
   - Else post it:
     - `<line>` on the RIGHT side of `<file>` in `gh pr diff`: a review comment on it (`gh api repos/{{REPO_SLUG}}/pulls/<number>/comments`, `commit_id` the head, `path`, `line`, `side: RIGHT`).
     - Only `<file>` in the diff: a review comment on the file (`subject_type: file`).
     - Otherwise, or GitHub rejects it: a top-level comment (`gh pr comment`).
   - A comment whose item is gone stays.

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
