---
status: accepted
---

# ADR-0010: Factory commits are marked by the committer

## Context

The factory told its commits from a human's by a `SANDCASTLE:` subject prefix. Repos have their own commit rules (commitlint, a ticket key first, others); the prefix breaks them, and `--no-verify` is forbidden.

## Decision

**A factory commit is one whose committer name is `sandcastle-factory`.** Everything else is a human's.

- The harness sets `GIT_COMMITTER_NAME` in every sandbox kind, `none` included, and the same name on the merges it makes on the host. The committer email and the author stay the human's.
- Subjects follow the repo's own rules. Merge commits take git's standard subject plus an `Issue: #<N>` line where the item has an issue.
- Merge commits are read back without their subject: issues by the `Issue: #<N>` line, an item's merge commit by its parent, the item branch's tip.

## Considered and rejected

- One fixed prefix, or a prefix per repo: no fixed text fits "start with the ticket number".
- A subject template per repo: a setting to maintain, and the factory would need to know where ticket numbers come from.
- A trailer such as `Sandcastle: true`: still part of the message, and it depends on an agent adding it.
- git notes: not pushed or fetched by default.

## Consequences

- No setting: any commit rule works.
- A human who rebases a take branch becomes the committer: those commits count as a human's, the safe side. So do factory commits of takes made before this change.
