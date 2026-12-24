import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { assertNoOpenTake, freeItemBranch, nextTakeBranch, pickLatestTake, type LatestTake, type RepoPrs, type RunKey } from "./branches.mjs";
import { issuesIn } from "./merge-record.mjs";
import { COMMITTER, githubUrl } from "./names.mjs";
import { sh, shEnv, succeeds } from "./shell.mjs";
import type { Repo, Workspace } from "./workspace.mjs";
import { parseWorktrees } from "./worktrees.mjs";

export const repoUrl = (repo: Repo): string => githubUrl(repo.slug);

const rootSchema = z.object({
  title: z.string(),
  state: z.string(),
});

const issueOf = (workspace: Workspace, root: number, fields: string): string => {
  const { home } = workspace;
  return sh(home.path, "gh", "issue", "view", `${root}`, "--repo", home.slug, "--json", fields);
};

// Whether the root issue is closed, for any reason. Issues live in the home repo only.
export const isRootClosed = (workspace: Workspace, root: number): boolean => rootSchema.pick({ state: true }).parse(JSON.parse(issueOf(workspace, root, "state"))).state === "CLOSED";

// Returns the root issue's title; throws unless the issue is open.
export const checkRoot = (workspace: Workspace, root: number): string => {
  const issue = rootSchema.parse(JSON.parse(issueOf(workspace, root, "title,state")));
  if (issue.state !== "OPEN") throw new Error(`#${root} is ${issue.state.toLowerCase()}.`);
  return issue.title;
};

// Branch names of local and origin refs, without the `origin/` prefix.
const refNames = (repo: Repo): ReadonlySet<string> =>
  new Set(
    sh(repo.path, "git", "for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes/origin")
      .split("\n")
      .map((ref) => ref.replace(/^origin\//, "")),
  );

const prSchema = z.array(z.object({ url: z.string(), headRefName: z.string() }));

const listOpenPrs = (repo: Repo): RepoPrs => ({
  repo: repo.name,
  prs: prSchema.parse(JSON.parse(sh(repo.path, "gh", "pr", "list", "--repo", repo.slug, "--state", "open", "--limit", "200", "--json", "url,headRefName"))),
});

const FETCH = ["fetch", "origin"] as const;

const fetchOrigin = (repo: Repo): void => {
  sh(repo.path, "git", ...FETCH);
};

// Whether `git fetch origin` succeeded; git's stderr reaches the console.
export const fetched = (repo: Repo): boolean => succeeds(repo.path, "git", ...FETCH);

const runKey = (workspace: Workspace, root: number): RunKey => ({ home: workspace.home.name, root });

// The next take's branch name, K counted in the home repo. Every repo is fetched: worktrees are cut from its fresh default branch.
export const integrationBranch = (workspace: Workspace, root: number): string => {
  assertNoOpenTake(runKey(workspace, root), workspace.repos.map(listOpenPrs));
  workspace.repos.forEach(fetchOrigin);
  return nextTakeBranch(runKey(workspace, root), refNames(workspace.home));
};

const MERGE_TREE_CONFLICT = 1;

// Whether its branch, if it exists, would conflict merging the default branch.
// A conflict: `git merge-tree` exits 1 and prints the tree; a failure (bad ref, old git) prints nothing and throws.
export const conflictsWithBase = (repo: Repo, branch: string): boolean => {
  if (!branchExists(repo, branch)) return false;
  try {
    sh(repo.path, "git", "merge-tree", "--write-tree", branch, repo.base);
    return false;
  } catch (error) {
    const { status, stdout } = error as { status?: number; stdout?: string };
    if (status === MERGE_TREE_CONFLICT && stdout) return true;
    throw error;
  }
};

export const isMerged = (repo: Repo, branch: string, into: string): boolean =>
  succeeds(repo.path, "git", "merge-base", "--is-ancestor", branch, into);

// The branch changes files against `into`; merges that only bring `into` in change none.
export const hasFileDiff = (repo: Repo, branch: string, into: string): boolean =>
  !succeeds(repo.path, "git", "diff", "--quiet", `${into}...${branch}`);

// Full messages of the merge commits the branch carries past the default branch, first-merged first.
export const mergeMessages = (repo: Repo, branch: string): readonly string[] =>
  sh(repo.path, "git", "log", "--merges", "--reverse", "--format=%B%x00", `${repo.base}..${branch}`).split("\0");

// `<short hash> <parent hashes>` of each merge commit the branch carries past the default branch.
export const mergeParents = (repo: Repo, branch: string): readonly string[] =>
  sh(repo.path, "git", "log", "--merges", "--format=%h %P", `${repo.base}..${branch}`).split("\n");

// The full hash of the branch's tip.
export const tipOf = (repo: Repo, branch: string): string => sh(repo.path, "git", "rev-parse", `refs/heads/${branch}`);

export const branchExists = (repo: Repo, branch: string): boolean =>
  succeeds(repo.path, "git", "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`);

// The latest take of the root by its branch, among local and origin refs of every repo. Every repo is fetched first.
export const latestTake = (workspace: Workspace, root: number): LatestTake => {
  workspace.repos.forEach(fetchOrigin);
  return pickLatestTake(runKey(workspace, root), workspace.repos.map((repo) => ({ repo: repo.name, refs: refNames(repo) })));
};

// Fails when the branch is checked out in the repo's main working tree: a worktree of it could not be made.
export const checkNotCheckedOut = (repo: Repo, branch: string): void => {
  if (sh(repo.path, "git", "branch", "--show-current") === branch) throw new Error(`\`${branch}\` is checked out in \`${repo.path}\`: run \`git switch ${repo.defaultBranch}\` there.`);
};

// Lines for the plan prompt: the open PRs of the branch, in the repos that have one.
export const openPrsText = (workspace: Workspace, branch: string): string => {
  const lines = workspace.repos.flatMap((repo) =>
    listOpenPrs(repo).prs.filter((pr) => pr.headRefName === branch).map((pr) => `- \`${repo.name}\`: ${pr.url}`),
  );
  return lines.length > 0 ? lines.join("\n") : "(none: the take has no open PR yet)";
};

// Path of the worktree that has the branch checked out, if any.
export const worktreeOf = (repo: Repo, branch: string): string | undefined =>
  parseWorktrees(sh(repo.path, "git", "worktree", "list", "--porcelain")).find((worktree) => worktree.branch === branch)?.path;

// Merges `origin/<branch>` into the local branch in a worktree on it; a conflict is aborted and thrown.
const mergeOrigin = (cwd: string, repo: Repo, branch: string): void => {
  const remote = `origin/${branch}`;
  try {
    shEnv(cwd, { GIT_COMMITTER_NAME: COMMITTER }, "git", "merge", "--no-edit", remote);
  } catch {
    sh(cwd, "git", "merge", "--abort");
    const commits = (range: string): string => sh(cwd, "git", "log", "--format=  %h %s", range) || "  (none)";
    throw new Error(
      `Merge conflict syncing ${branch} with ${remote} in ${repo.name}.\n` +
        `Local only:\n${commits(`${remote}..${branch}`)}\nOrigin only:\n${commits(`${branch}..${remote}`)}\n` +
        `In the worktree of \`${branch}\` (none: \`git -C ${repo.path} worktree add <dir> ${branch}\`), run \`git merge ${remote}\`, fix the conflicts, commit, then re-run resume.`,
    );
  }
};

// Syncs the local branch with origin's before a resume: missing local created, behind brought up, diverged merged.
// A missing origin branch is left to the PR phase's push. A kept worktree on the branch with uncommitted changes stops the run.
export const syncWithOrigin = (repo: Repo, branch: string): void => {
  const remote = `origin/${branch}`;
  const kept = worktreeOf(repo, branch);
  if (kept !== undefined && sh(kept, "git", "status", "--porcelain") !== "") throw new Error(`Uncommitted changes on ${branch} in ${repo.name}: ${kept}`);
  const hasRemote = succeeds(repo.path, "git", "rev-parse", "--verify", "--quiet", `refs/remotes/${remote}`);
  if (!hasRemote) return;
  if (!branchExists(repo, branch)) {
    sh(repo.path, "git", "branch", branch, remote);
    return;
  }
  if (isMerged(repo, remote, branch)) return;
  if (kept !== undefined) {
    mergeOrigin(kept, repo, branch);
    return;
  }
  const temp = join(mkdtempSync(join(tmpdir(), "sandcastle-sync-")), "worktree");
  sh(repo.path, "git", "worktree", "add", temp, branch);
  try {
    mergeOrigin(temp, repo, branch);
  } finally {
    sh(repo.path, "git", "worktree", "remove", "--force", temp);
  }
};

export const itemBranch = (repo: Repo, integration: string, slug: string): string => freeItemBranch(integration, slug, refNames(repo));

// Issues whose merge commit the branch carries past the repo's default branch, in first-merged order.
export const mergedIssues = (repo: Repo, branch: string): readonly number[] => issuesIn(mergeMessages(repo, branch));
