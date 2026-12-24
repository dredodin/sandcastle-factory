# Repo image

Agents work inside a container. Each repo gets its own container image, so its agents have the tools that repo's checks need.

- **Recipe**: `.sandcastle/repos/<name>/Containerfile`. Start from `FROM sandcastle-factory:base`, add what `verify.sh` needs.
- **Build**: `setup` builds missing images after asking you.
- **Changed the Containerfile?** Delete the old image, then run setup again:

  ```sh
  docker rmi sandcastle:<home>-<name>   # or podman; names lowercase
  npm run sandcastle -- setup
  ```

With `SANDBOX=none` there are no images.

## Host folders in the sandbox

Any folder of your machine can appear in the sandbox: packages from a private source, ready dependencies, anything. List it in `.sandcastle/repos/<name>/mounts`, one `<host path> -> <sandbox path>` per line (`#` and blank lines skipped). Every sandbox of that repo gets it, read-only; end the line with ` (rw)` to allow writing. With `SANDBOX=none` agents see your folders anyway.

The factory only mounts. Everything else is the repo's: `ENV` in the `Containerfile` (changed it: rebuild the image, as above), any command in `setup.sh`, or the repo's [pre-run hook](#pre-run-hook).

- `(rw)`: what agents write lands on your machine, and all sandboxes of the repo share the folder. Sandboxes run in parallel.
- Mount outside any folder the tool writes to: a mount makes its parent folders root-owned, and the tool loses write access there.
- Anything missing from the folder, the sandbox still cannot get. Fetch it on your machine, then run again, or let the [pre-run hook](#pre-run-hook) do it.
- Agents can read all of the folder. Keep secrets out of it.

### Pre-run hook

`.sandcastle/repos/<name>/hooks/pre-run.sh`, optional: the factory runs it with `bash` on your machine, once per run, before the repo's first sandbox opens. Only for repos the run uses, also with `SANDBOX=none`.

- Working directory: the root of the repo's clone, your working copy. Read files from `$1`, not from disk: `git show "$1:package-lock.json"`.
- `$1`: the ref the run starts from. Take: `origin/<default branch>`. Resume: the take branch, or the default branch for a repo new to the take.
- Environment: the factory's own process, `.env`'s secrets included. Feed credentials stay on your machine, never in a sandbox.
- Always your checkout's copy, never one from a take branch.
- Non-zero exit: the run stops; the error names the hook and ends with its output.
- Decide yourself whether there is work, for example by a lockfile hash.

Example: Windows host, Linux sandbox, npm packages from a private feed. `mounts` maps the host npm cache, `setup.sh` runs `npm ci --offline`. `hooks/pre-run.sh`:

```sh
#!/bin/bash
# Fills the host npm cache with the Linux packages of the lockfile at $1.
set -euo pipefail
lock=$(git show "$1:package-lock.json")
hash=$(printf '%s' "$lock" | sha256sum | cut -d' ' -f1)
stamp=$(git rev-parse --git-path sandcastle-npm-cache.hash)
[ "$(cat "$stamp" 2>/dev/null)" = "$hash" ] && exit 0
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git show "$1:package.json" > "$tmp/package.json"
printf '%s' "$lock" > "$tmp/package-lock.json"
cp .npmrc "$tmp/" 2>/dev/null || true
(cd "$tmp" && npm ci --ignore-scripts --os=linux --cpu=x64 --libc=glibc)
echo "$hash" > "$stamp"
```

### Example: .NET with a private NuGet feed

`mounts`:

```text
~/.nuget/packages -> /home/agent/nuget-packages
```

`Containerfile`:

```dockerfile
ENV NUGET_FALLBACK_PACKAGES=/home/agent/nuget-packages
ENV NuGetAudit=false
```

`setup.sh`: plain `dotnet restore`.

NuGet's own gotchas:

- Mount outside `~/.nuget/`, or NuGet fails with `Failed to read NuGet.Config due to unauthorized access`.
- `NuGetAudit=false`: the vulnerability audit calls the sources and fails the restore (`NU1900`) under `TreatWarningsAsErrors`.
- The folder must be a restored cache (`<id>/<version>/…`), not bare `.nupkg` files. To hold only one app's packages, run on the host: `dotnet restore --packages <folder>`.
- A package missing from the folder, say a new version an agent adds, sends NuGet to the feed and the restore fails with `NU1301`. Run `dotnet restore` on the host.

### Example: ready `node_modules`

No install: every sandbox reuses one folder. Build it once in the repo's image, on your machine:

```sh
podman run --rm --entrypoint sh -v "$PWD:/repo:ro" -v "<folder>:/out" sandcastle:<home>-<name> -c 'cp /repo/package*.json /out && cd /out && npm ci'
```

`mounts`:

```text
<folder>/node_modules -> /home/agent/deps/node_modules
```

`setup.sh`:

```sh
ln -sfn /home/agent/deps/node_modules node_modules
```

- The sandbox path must end in `node_modules`: Node looks for packages by the real path of the link.
- `.gitignore`: `node_modules`, no trailing slash. `node_modules/` does not match a link.
- Dependencies changed: build the folder again. Read-only, agents cannot add a package.
