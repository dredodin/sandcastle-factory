# Task

Merge these branches into the current branch, in order, each with its command verbatim:

{{MERGES}}

For each branch:

1. Run its command.
2. Conflicts: read both sides, resolve so both sides' intent survives, commit the merge with that same message.
3. `{{VERIFY}}`. Red: fix and commit before the next branch.

Rules for this run:

- Commit subjects start with `SANDCASTLE:`; the commands above already do. A merge commit keeps its command's messages, an `Issue: #<N>` line only where the command has one.
- `{{VERIFY}}` before every commit; never commit red. Never an empty commit, never `--no-verify`, never weaken a check to make it pass.
- Leave nothing uncommitted.
- Nobody is there to answer: never ask a question, decide and go on.

Every branch must end up merged.

Once complete, output <promise>COMPLETE</promise>.
