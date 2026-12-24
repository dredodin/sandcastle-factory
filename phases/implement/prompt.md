# Context

## The work

{{WORK}}

{{READ}}

## The root issue

!`gh issue view {{ROOT}} --repo {{HOME_SLUG}} --json number,title,body,comments --jq '{number,title,body,comments: [.comments[].body]}'`

## Other repos of this run

The same change may continue in other repos, on the same branch name. Their branches, for reference only (you cannot edit them from here):

{{OTHER_BRANCHES}}

## Recent Sandcastle commits (last 10)

!`git log --oneline --committer="{{COMMITTER}}" -10`

# Run conditions

- Task: {{TITLE}}, the work above. It is the only task. The root is context: other sub-issues of it are other runs' work.
- Branch `{{BRANCH}}`. The commit you started from, the fixed point for your review step: !`git rev-parse HEAD`
- Nobody is there to answer: never ask a question, decide and go on. Where a decision is needed, make it, keep it as small as the work allows, and record it in the commit message. Where the work is genuinely under-specified, stop rather than guess wide.
- Run `{{VERIFY}}` before every commit. Red: fix, never commit. Never `--no-verify`. Never weaken, skip or delete a check to make a commit pass: a check that refuses is right until an issue says otherwise.
- Commit subjects follow the repo's own commit rules (hook configuration, contributing docs, agent instructions file, recent history); no rules: a short subject saying what changed.
- A ticket key the rules require comes from the issue or the root issue; not named there: `cannot finish`, never an invented key.
- Commit bodies have an `Issue: #{{ISSUE}}` line and say what changed and which decisions were made.
- Leave nothing uncommitted: that fails the run.
- Cannot finish: leave nothing uncommitted.

# Procedure

1. Write the work, test first where there is a seam.
2. Review it: launch fresh-context subagents in parallel on `git diff <start commit>`, each reporting alone.
   - **Standards**, if the diff has code: breaches of the repo's documented standards in your own lines, `.sandcastle/repos/{{REPO_NAME}}/CODING_STANDARDS.md` when present (wins on conflict). No smell judgement calls, nothing about pre-existing code.
   - **Docs**, if the diff has code or Markdown: hard breaches of the repo's doc conventions in lines your diff added, and docs that describe the changed code and are now wrong. No judgement calls, nothing pre-existing.
   - **Spec**, always: anything missing, extra or wrong, quoting the spec line.
3. Fix every finding of the review step, except one that contradicts the task or an ADR: name it in the commit body.
4. `{{VERIFY}}`, commit.

# Outcome

End by printing one outcome as JSON inside `<outcome>` tags. The factory reads it, {{REPORT}}.

- `committed`: the work is committed (the default). No note needed.
- `done without code`: the work needs no commit (a measurement, a manual check). Note: the result.
- `already done`: the task's criteria already hold on this branch. No review, no commit. Note: the commit that did it.
- `cannot finish`: blocked or failed; never for work that is merely hard. Note: what was done and what stopped you.

<outcome>
{"outcome": "committed", "note": ""}
</outcome>

After the outcome, whichever it is, print:

<promise>COMPLETE</promise>
