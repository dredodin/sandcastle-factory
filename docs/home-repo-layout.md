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
    ├── hooks/pre-run.sh   # optional; runs with bash on the host in the repo's clone, once per run before the repo's first sandbox; its start ref as $1
    ├── deep-verify.sh     # optional; slow check, run once per review pass, base branch as $1
    ├── CODING_STANDARDS.md  # optional; your standards, copied into every worktree; reviewers read them on top of the repo's own; yours win on conflict
    └── source             # app repos only; link to the app repo's clone (junction on Windows)
```

`.gitignore`:

```text
.sandcastle/.env
.sandcastle/repos/*/source
.sandcastle/logs/
.sandcastle/stats.json
.sandcastle/worktrees/
```

Issues: whoever slices an issue into sub-issues sets each one's [repo label](../GLOSSARY.md).
