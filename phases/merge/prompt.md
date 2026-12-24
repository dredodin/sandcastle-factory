# Task

Merge these branches into the current branch, in order, each with its command verbatim:

{{MERGES}}

For each branch:

1. Run its command.
2. Conflicts: read both sides, resolve so both sides' intent survives, commit the merge with that same message.
3. `{{VERIFY}}`. Red: fix and commit before the next branch.

Rules for this run:

- Your own fix commits follow the repo's own commit rules (hook configuration, contributing docs, agent instructions file, recent history); no rules: a short subject saying what changed. Never an invented ticket key.
- A merge commit keeps its command's messages, an `Issue: #<N>` line only where the command has one, unless a commit hook refuses them.
- A commit hook that refuses a merge message: rewrite its subject by those rules, keep the `Issue: #<N>` line.
- `{{VERIFY}}` before every commit; never commit red. Never an empty commit, never `--no-verify`, never weaken a check to make it pass.
- Leave nothing uncommitted.
- Nobody is there to answer: never ask a question, decide and go on.

Every branch must end up merged.

Once complete, output <promise>COMPLETE</promise>.
