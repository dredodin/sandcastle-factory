import { readFileSync } from "node:fs";
import type { ResumeSandboxRunResultOptions, SandboxRunResult } from "@ai-hero/sandcastle";
import { handledOf, handledText } from "../../shared/comments.mjs";
import { extract } from "../../shared/extract.mjs";
import { hasIssue, itemId, takenItems } from "../../shared/item.mjs";
import { log, timedPhase } from "../../shared/logger.mjs";
import { planOutputSchema } from "../../shared/plan-output.mjs";
import { promptPath } from "../../shared/paths.mjs";
import { fillPrompt } from "../../shared/prompt.mjs";
import { rejectedText, reportsText } from "../../shared/record.mjs";
import { itemBranch } from "../../shared/repo.mjs";
import { DISCLAIMER, IDLE_TIMEOUT_SECONDS, phaseAgent, type Cycle, type Plan, type Run } from "../../shared/run.mjs";
import { reposText } from "../../shared/text.mjs";
import { repoNamed } from "../../shared/workspace.mjs";

// Runs the plan prompt, either in a fresh session or continuing the last plan's.
export type PlanSession = (prompt: string, options: ResumeSandboxRunResultOptions) => Promise<SandboxRunResult>;

export const freshPlan = (run: Run): PlanSession => async (prompt, options) =>
  (await run.integrations.get(run.workspace.home)).run({ ...options, agent: run.agents.PLAN, prompt, maxIterations: 1 });

// What to do now: the unblocked issues among the `candidates`, sub-issues moved to Agent working, and `work` items.
// The plan agent runs in the home repo's integration worktree; `openPrs` lists the run's open PRs to read comments from (resume, and each Wave after the first).
// `next` resumes this plan's session when the provider can (sandcastle's `resume`), else starts fresh.
export const plan = async (
  cycle: Cycle,
  openPrs: readonly string[],
  candidates: readonly number[],
  session: PlanSession,
): Promise<Plan & { readonly next: PlanSession }> => {
  const { workspace, branch } = cycle;
  const { home, repos } = workspace;
  // A take's first cycle creates the home branch here, before the plan agent runs.
  await cycle.integrations.get(home);
  const prompt = fillPrompt(readFileSync(promptPath("plan"), "utf8"), {
    ROOT: String(cycle.root),
    INTEGRATION_BRANCH: branch,
    DISCLAIMER,
    HOME_SLUG: home.slug,
    HOME_NAME: home.name,
    REPOS: reposText(home.name, repos),
    CANDIDATES: candidates.length === 0 ? "(none)" : candidates.map((issue) => `#${issue}`).join(", "),
    OPEN_PRS: openPrs.length === 0 ? "(none: the take has no open PR yet)" : openPrs.join("\n"),
    REVIEW_REPORTS: reportsText(cycle.record.reports()),
    REJECTED: rejectedText(cycle.record.rejected()),
    HANDLED: handledText(cycle.record.handled()),
  });
  const result = await timedPhase(`plan ${cycle.number}`, `plan ${home.name}`, () => session(prompt, {
    completionSignal: "</plan>",
    name: "plan",
    idleTimeoutSeconds: IDLE_TIMEOUT_SECONDS,
    logging: phaseAgent(cycle, "PLAN", "plan", home.name).logging,
  }));

  const planned = extract(result.stdout, "plan", planOutputSchema(repos));
  cycle.record.reject(planned.rejected);
  // An item without an issue has no card to move; an issue that is no candidate is dropped.
  const started = await Promise.all(planned.items.map(async (item) => {
    if (!hasIssue(item)) return true;
    if (candidates.includes(Number(item.issue))) return cycle.kanban.move(Number(item.issue), "planned", "");
    log.warn(`  #${item.issue}: not a candidate, dropped.`);
    return false;
  }));
  const branched = takenItems(planned.items, started).map(({ item, position, slug }) => ({ position, item: { ...item, branch: itemBranch(repoNamed(workspace, item.repo), branch, slug) } }));
  const items = branched.map(({ item }) => item);
  cycle.record.handle(handledOf(planned.comments, branched.map(({ position, item }) => ({ position, branch: item.branch }))));
  items.forEach((item) => log.info(`  ${itemId(item)}: ${item.title} → ${item.repo}: ${item.branch}`));
  return { items, next: result.resume ?? freshPlan(cycle) };
};
