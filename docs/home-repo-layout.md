# Home repo layout

What the factory reads from the [home repo](../GLOSSARY.md). `/onboarding-factory` and `setup` create most of it.

```text
.sandcastle/
├── .env                   # per machine, holds the tokens, models, sandbox and Kanban; the setup wizard writes it
├── logs/                  # one folder per run
├── stats.json             # per machine, recent phase, setup.sh and pre-run.sh durations; the factory writes it
├── worktrees/             # sandbox worktrees; the factory makes them
└── repos/<name>/          # one folder per repo of the Workspace, home repo included
    ├── Containerfile      # the repo image
    ├── setup.sh           # runs in the sandbox once the worktree is ready
    ├── verify.sh          # agents run it before every commit
    ├── sparse-checkout    # optional; what sandbox worktrees check out (git non-cone patterns); the home repo's keeps `.sandcastle/repos/`
    ├── mounts             # optional; host folders the sandbox sees, `<host path> -> <sandbox path>` per line, ` (rw)` at the end to allow writing
    ├── hooks/pre-run.sh   # optional; the pre-run hook
    ├── deep-verify.sh     # optional; slow check, run once per review pass, base branch as $1
    ├── enrich-pr.sh       # optional; the enrich PR script, below
    ├── CODING_STANDARDS.md  # optional; your standards, copied into every worktree; reviewers read them on top of the repo's own; yours win on conflict
    └── source             # app repos only; link to the app repo's clone (junction on Windows)
```

`enrich-pr.sh`: the [enrich PR script](../GLOSSARY.md), run by the PR agent before it writes the PR body, base branch as `$1`, in the integration sandbox: files earlier phases left there, outside the worktree, are still there. It must leave the worktree as it found it; changes or commits it leaves are undone and count as a failure. A failure (also a non-zero exit) does not stop the PR: the body shows it with the end of the output. It prints Markdown; both sections are optional:

- `## Evidence`: added verbatim to the PR body's Evidence section, replaced at each PR phase. Local images in it are uploaded.
- `## Comments`: a list; each item one PR comment, never dropped, optionally starting with `<file>:<line>` or `<file>`: the line in the diff → a thread on it; only the file → a thread on the file; else a top-level comment. Its first line, the line number left out, is its subject: a later run posts an unchanged item once, edits the comment of an item with the same subject, and leaves a comment whose item is gone.

`.gitignore`:

```text
.sandcastle/.env
.sandcastle/repos/*/source
.sandcastle/logs/
.sandcastle/stats.json
.sandcastle/worktrees/
```

Issues: whoever slices an issue into sub-issues sets each one's [repo label](../GLOSSARY.md).
