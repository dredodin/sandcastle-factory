# sandcastle-factory

An AFK orchestrator: it turns one issue tree into pull requests across several repos, with agents working in sandboxes and no human asked mid-run.

## Repos

**Factory**:
The program that turns one issue tree into pull requests, running each phase as an agent in a sandbox. Shared by every home repo, it knows none of them: what is particular to a repo lives in that home repo.
_Avoid_: sandcastle (the library it runs agents with), pipeline, orchestrator

**Home repo**:
The repo the factory runs from. It holds the issues, the repo folders and the per-machine settings.
_Avoid_: hub, main repo, host repo

**App repo**:
Any repo of the Workspace other than the home repo.
_Avoid_: child repo, target repo

**Workspace**:
The home repo plus every app repo with a folder in its `.sandcastle/repos/`. One run may touch any of them.
_Avoid_: monorepo, project

**Agent instructions file**:
A repo's `AGENTS.md`, `CLAUDE.md` or `.github/copilot-instructions.md`, whichever exists; it rules that repo's slow suites.
_Avoid_: prompt file, rules file

**Repo label**:
The `repo:<name>` label on an issue, naming the repo its work is done in. No repo label means the home repo.
_Avoid_: routing tag

## Issues

**Issue**:
A GitHub issue in the home repo: the base unit of work. Every issue of a run lives there ([ADR-0006](docs/adr/0006-issues-live-in-the-home-repo.md)).

**Spec**:
An issue `/to-spec` writes. Usually the root issue of a run.

**Ticket**:
An issue `/to-tickets` writes. Usually a sub-issue of a spec.

## Runs

**Root issue**:
The issue a run is started on. Its direct sub-issues are the work; without sub-issues the root itself is.
_Avoid_: epic, parent ticket

**Run**:
One invocation of the factory on a root issue: either a take or a resume. `setup` and `clean` are human commands, not runs.

**Take**:
A run that starts fresh integration branches for a root issue. Takes of one root are numbered 1, 2, 3…
_Avoid_: attempt, try

**Resume**:
A run that continues the latest take of a root issue, found by its branch, from whatever state it stopped in: syncs its branches with GitHub, turns open PR comments into work, then reviews and opens or updates the PR of every repo ahead of its default branch.
_Avoid_: retry, rerun

**Open take**:
A take whose pull requests are still open. A root issue has at most one.

**Cycle**:
One plan → implement → merge pass inside a run. Each cycle first asks whether work is left: a candidate, unread review findings or an open PR; none, no plan runs. A run repeats cycles until a cycle has no items.
_Avoid_: round, iteration

**Wave**:
Cycles, review passes and the PR phase, in that order. A run is one or more Waves; a new Wave starts only for cross-repo `blockedBy`, once the blocker repo's PR has a preview.
_Avoid_: round, iteration, pass, stretch

**Phase**:
One step in a run: plan, implement, merge, review or PR. Each is an agent's, except a merge without conflicts and with a green verify script: a script does it.
_Avoid_: stage, step

**Review report**:
What branch review prints for one repo: its findings inside `<review>` tags and its Review notes inside `<review-notes>` tags, each empty when none. It creates no issue and lives only in the run.
_Avoid_: review issue

**Review note**:
A review observation that is never work: a smell judgement call on a line the branch added, or a breach in pre-existing code that a line of the branch triggers. Each names that diff line.
_Avoid_: nit, suggestion

**Item**:
One unit of work a plan hands to one implement agent: an unblocked candidate (a sub-issue in Ready for agent, or the root issue when it has none and was not worked yet), or work the plan wrote as text from a Review report or PR comments (no issue, no Kanban card). Always in exactly one repo.
_Avoid_: task, job, work unit, ticket (when you mean any sub-issue)

**Claim**:
A run's hold on its root issue: the named pipe of that root, listened on for the run's life. A second run on the same root finds the name taken and is refused; a killed process frees it, or leaves a socket file the next run clears.
_Avoid_: lock

## Branches and delivery

**Integration branch**:
The branch a take collects its work on, one per touched repo, with the same name in each.
_Avoid_: feature branch, run branch

**Item branch**:
The short-lived branch one item is implemented on before it is merged into its integration branch.

**Own reply**:
A comment the factory's agents post under the account of the engineer who started the run, marked as such. Never read as a request.
_Avoid_: bot comment

## Sandboxes

**Sandbox**:
The isolated place an agent works in: a docker or podman container, or the host itself when there is none.
_Avoid_: VM, environment

**Repo image**:
The container image one repo's agents run in, built on the factory's base image plus what that repo's checks need.
_Avoid_: dev image

**Verify script**:
The repo's own check every agent runs before each commit. A red verify script means no commit.
_Avoid_: CI, pre-commit hook

**Pre-run hook**:
A repo's own optional script the factory runs on the host before the repo's sandboxes.
_Avoid_: setup script, git hook

**Deep verify script**:
The repo's own slow check, optional, run once over a whole branch at each review pass. What it reports feeds the Review report.
_Avoid_: slow verify, nightly check

**Enrich PR script**:
A repo's own optional script the PR agent runs once per PR phase, on the final code. What it prints goes on the PR as evidence and comments.
_Avoid_: PR hook, report script

## Kanban

**Kanban**:
The home repo's GitHub Project.
_Avoid_: board, project

**Status**:
An issue's column on the Kanban: Backlog, Ready for agent, Agent working, In review or Done.
_Avoid_: state, stage

## Setup

**Setup wizard**:
The terminal walk-through `setup` opens: the only writer of `.sandcastle/.env`. Asks only what `.env` holds.

**Wizard stage**:
One step of the setup wizard.
_Avoid_: phase
