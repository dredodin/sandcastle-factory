// `resume <N>`: continues the latest take of issue N from whatever state it stopped in, found by its branch.
// Syncs the branches with origin, same cycle as `take`, then review and the PR phase for every repo whose take branch changes files against its default branch; the cycles then run again: a new Wave only for cross-repo `blockedBy`, else the run ends.

import { loadAgents } from "../shared/agents.mjs";
import type { Env } from "../shared/env.mjs";
import { branchExists, checkNotCheckedOut, checkRoot, hasFileDiff, latestTake, mergedIssues, openPrLines, syncWithOrigin } from "../shared/repo.mjs";
import { openRecord } from "../shared/record.mjs";
import type { Run } from "../shared/run.mjs";
import { withIntegrations, type SandboxSpec } from "../shared/sandbox.mjs";
import { repoNamed, type Repo, type Workspace } from "../shared/workspace.mjs";
import { openKanban } from "../shared/kanban.mjs";
import { cycles, finish, startRun } from "./cycle.mjs";

export const resume = async (workspace: Workspace, env: Env, root: number): Promise<string> => {
  const { agents, settings } = loadAgents(env);
  const gate = openKanban(workspace, env.kanban, root);
  const title = checkRoot(workspace, root);
  const { branch, repos } = latestTake(workspace, root);
  repos.forEach((name) => checkNotCheckedOut(repoNamed(workspace, name), branch));
  repos.forEach((name) => syncWithOrigin(repoNamed(workspace, name), branch));

  const context = { workspace, env };
  // A repo new to the take starts from its default branch.
  const specFor = (repo: Repo): Omit<SandboxSpec, "name"> => ({ repo, branch, baseBranch: branchExists(repo, branch) ? branch : repo.base });
  return gate.run("resume", () => branch, (kanban) => {
    const logs = startRun("resume", { workspace, env, settings }, root, title, branch);
    return withIntegrations(context, specFor, async (integrations) => {
      const rootMerged = repos.some((name) => mergedIssues(repoNamed(workspace, name), branch).includes(root));
      const run: Run = { agents, context, workspace, kanban, root, title, branch, integrations, logs, record: openRecord(), rootMerged };
      const prs = openPrLines(workspace, branch);
      const planned = await cycles(run, prs, "Work");
      const touched = (): readonly Repo[] => workspace.repos.filter((repo) => branchExists(repo, branch) && hasFileDiff(repo, branch, repo.base));
      if (touched().length === 0) return { text: "Nothing to resume", pr: false };
      return { text: await finish(run, prs, touched, planned), pr: true };
    });
  });
};
