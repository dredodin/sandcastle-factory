import { writeFileSync } from "node:fs";
import { itemId, type Item } from "../../shared/item.mjs";
import { log, timedPhase } from "../../shared/logger.mjs";
import { mergeCommand, mergeSubject, messagesFor } from "../../shared/merge-record.mjs";
import { verifyCommand } from "../../shared/names.mjs";
import { inParallel } from "../../shared/parallel.mjs";
import { promptPath } from "../../shared/paths.mjs";
import { isMerged } from "../../shared/repo.mjs";
import { IDLE_TIMEOUT_SECONDS, phaseAgent, type Cycle } from "../../shared/run.mjs";
import type { Repo } from "../../shared/workspace.mjs";

// One branch to merge for `of` (an item, or the default branch): the exact merge command, and what the branch brings.
type Merge<T> = { readonly of: T; readonly branch: string; readonly command: string; readonly brings: string };

// Script first: one chain merges every branch in order, then verifies; on any failure it puts HEAD back and exits non-zero,
// and the merge agent takes over with the merge prompt. Resolves to what was left out either way.
const runMerge = async <T extends unknown>(cycle: Cycle, repo: Repo, name: string, merges: readonly Merge<T>[]): Promise<readonly T[]> => {
  const integration = await cycle.integrations.get(repo);
  const byScript = await timedPhase(`${name} ${repo.name}`, `${name} ${repo.name}`, async () => {
    const scriptLog = cycle.logs.next(`${name}-script`, repo.name);
    const steps = [...merges.map((merge) => merge.command), verifyCommand(repo.name)].join(" && ");
    const chain = await integration.exec(
      `exec 2>&1; head=$(git rev-parse HEAD) || exit 1; { ${steps}; } || { git merge --abort 2>/dev/null; git reset --hard "$head"; exit 1; }`,
    );
    writeFileSync(scriptLog, `${chain.stdout}\nexit ${chain.exitCode}\n`);
    if (chain.exitCode !== 0) {
      await integration.run({
        promptFile: promptPath("merge"),
        promptArgs: {
          MERGES: merges.map(({ command, brings }) => `- \`${command}\` — ${brings}`).join("\n"),
          VERIFY: verifyCommand(repo.name),
        },
        maxIterations: 1,
        name: "merge",
        idleTimeoutSeconds: IDLE_TIMEOUT_SECONDS,
        ...phaseAgent(cycle, "MERGE", `${name}-agent`, repo.name),
      });
    }
    return chain.exitCode === 0;
  });
  const branches = merges.map((merge) => merge.branch);
  const unmerged = branches.filter((branch) => !isMerged(repo, branch, integration.branch));
  const merged = branches.filter((branch) => !unmerged.includes(branch));
  if (unmerged.length > 0) log.warn(`Merge in ${repo.name} left out ${unmerged.join(", ")}.`);
  log.info(`Merged into ${repo.name} ${integration.branch} by ${byScript ? "script" : "agent"}: ${merged.join(", ")}`);
  return merges.filter((merge) => unmerged.includes(merge.branch)).map((merge) => merge.of);
};

// Repos merge concurrently; items of one repo in their given order. Resolves to the items whose branch was left out.
export const merge = async (cycle: Cycle, items: readonly Item[]): Promise<readonly Item[]> => {
  const repos = cycle.workspace.repos.filter((repo) => items.some((item) => item.repo === repo.name));
  const unmerged = await inParallel(repos, (repo) => repo.name, (repo) =>
    runMerge(
      cycle,
      repo,
      "merge",
      items
        .filter((item) => item.repo === repo.name)
        .map((item) => ({ of: item, branch: item.branch, command: mergeCommand(item.branch, messagesFor(item, cycle.root, cycle.branch)), brings: `${itemId(item)}: ${item.title}` })),
    ),
  );
  return unmerged.flat();
};

// Brings each repo's default branch into its integration branch, repos concurrently; throws if one is left out.
export const mergeDefaults = async (cycle: Cycle, repos: readonly Repo[]): Promise<void> => {
  const unmerged = await inParallel(repos, (repo) => repo.name, (repo) =>
    runMerge(cycle, repo, "merge-default", [
      { of: repo, branch: repo.base, command: mergeCommand(repo.base, [mergeSubject(repo.base, cycle.branch)]), brings: "brings the branch up to date" },
    ]),
  );
  if (unmerged.flat().length > 0) throw new Error(`Merge of the default branch failed in ${unmerged.flat().map((left) => left.name).join(", ")}.`);
};
