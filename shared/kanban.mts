// The Kanban: the state machine of an issue's Status, and the `gh` calls that apply it. A failed call throws; no write is best effort.
// Token scopes: README, Requirements.

import { z } from "zod";
import { message } from "./cli.mjs";
import { log } from "./logger.mjs";
import { githubUrl, slugFromRemote } from "./names.mjs";
import { latestTake } from "./repo.mjs";
import { DISCLAIMER } from "./run.mjs";
import { sh, shIn } from "./shell.mjs";
import { STATUSES, type Status } from "./status.mjs";
import type { Workspace } from "./workspace.mjs";

export type KanbanRef = { readonly owner: string; readonly number: number };

// What a run came to: its report, and whether it opened or updated a PR.
export type RunResult = { readonly text: string; readonly pr: boolean };

export type Next =
  | { readonly type: "set"; readonly status: Status }
  | { readonly type: "close"; readonly reason: "completed" | "not planned" }
  | { readonly type: "reopen" }
  | { readonly type: "refuse"; readonly reason: string };

const set = (status: Status): Next => ({ type: "set", status });
const close = (reason: "completed" | "not planned"): Next => ({ type: "close", reason });

// The machine: each event, the Statuses it may start from, and what it does. Root: take .. run ended without PR. Sub-issue: the rest.
type Move = { readonly from: readonly Status[]; readonly to: Next };

const MOVES = {
  take: { from: ["Ready for agent", "In review"], to: set("Agent working") },
  resume: { from: ["Ready for agent", "Agent working", "In review"], to: set("Agent working") },
  "pr opened": { from: ["Agent working"], to: set("In review") },
  "run ended without pr": { from: ["Agent working"], to: set("Backlog") },
  planned: { from: ["Ready for agent"], to: set("Agent working") },
  merged: { from: ["Agent working"], to: close("completed") },
  "done without code": { from: ["Agent working"], to: close("completed") },
  "already done": { from: ["Agent working"], to: close("completed") },
  "cannot finish": { from: ["Agent working"], to: set("Backlog") },
  "merge conflict": { from: ["Agent working"], to: set("Backlog") },
  crashed: { from: ["Agent working"], to: set("Ready for agent") },
  retake: { from: ["Done"], to: { type: "reopen" } },
} satisfies Record<string, Move>;

export type Event = keyof typeof MOVES;

// What implement reports; `committed` is merged first, the rest are events.
export const OUTCOMES = ["committed", "done without code", "already done", "cannot finish"] as const;
export type Outcome = (typeof OUTCOMES)[number];

// What an implement run reports: one outcome the harness maps to the sub-issue's move.
export type ImplementOutcome = { readonly outcome: Outcome; readonly note: string };

// The reported outcome checked against the run's commit count: commits are never dropped, a claim without them never merges.
export const reconcileOutcome = (reported: ImplementOutcome, commits: number): ImplementOutcome => {
  if (reported.outcome === "cannot finish") return reported;
  if (reported.outcome === "committed") {
    return commits > 0 ? reported : { outcome: "cannot finish", note: "The run reported committed with no commits." };
  }
  if (commits === 0) return reported;
  return { outcome: "committed", note: `Reported "${reported.outcome}", but the run has commits.${reported.note === "" ? "" : ` ${reported.note}`}` };
};

// What the factory does with an issue in `status` (null: not on the Kanban) on `event`.
export const next = (status: Status | null, event: Event): Next => {
  const { from, to }: Move = MOVES[event];
  if (from.some((entry) => entry === status)) return to;
  return { type: "refuse", reason: `${event} needs Status ${from.join(" or ")}, it is ${status ?? "not on the Kanban"}` };
};

// Why the Status options cannot run the machine; empty when they can.
export const preflight = (options: readonly string[]): readonly string[] => [
  ...STATUSES.filter((status) => !options.includes(status)).map((status) => `Status option "${status}" is missing: add it`),
  ...options.filter((option) => !STATUSES.some((status) => status === option)).map((option) => `Status option "${option}" is extra: remove it or rename it to one of ${STATUSES.join(", ")}`),
];

// The root and its sub-issues, each with its Status on the Kanban (null: no card there, no Status set, or one the machine does not know).
export type Tree = { readonly subIssues: readonly number[]; readonly statuses: ReadonlyMap<number, Status | null> };

// The tree's sub-issues in the Status.
export const inStatusOf = (tree: Tree, wanted: Status): readonly number[] => tree.subIssues.filter((issue) => tree.statuses.get(issue) === wanted);

const nodeSchema = z.object({
  number: z.number(),
  projectItems: z.object({ nodes: z.array(z.object({ project: z.object({ id: z.string() }), fieldValueByName: z.object({ name: z.string() }).nullable() })) }),
});
const treeSchema = z.object({ data: z.object({ repository: z.object({ issue: nodeSchema.extend({ subIssues: z.object({ nodes: z.array(nodeSchema) }) }) }) }) });

// `gh api graphql` output of the tree query → the Tree, reading only the item of the project `projectId`.
export const treeOf = (json: string, projectId: string): Tree => {
  const { issue } = treeSchema.parse(JSON.parse(json)).data.repository;
  const statusOf = (node: z.infer<typeof nodeSchema>): Status | null => {
    const name = node.projectItems.nodes.find((item) => item.project.id === projectId)?.fieldValueByName?.name;
    return STATUSES.find((status) => status === name) ?? null;
  };
  return {
    subIssues: issue.subIssues.nodes.map((sub) => sub.number),
    statuses: new Map([issue, ...issue.subIssues.nodes].map((node) => [node.number, statusOf(node)])),
  };
};

// Stryker disable all: from here the code is `gh` calls, beside the pure machine above.
export type Kanban = {
  // Applies `event` to the issue: reads its Status, asks the machine, writes. A refusal is logged. Resolves to whether it was not refused.
  // The root's card moves only by `run`; here it only gets the note of an implement outcome or a merge conflict.
  readonly move: (issue: number, event: Event, note: string) => Promise<boolean>;
  // The root's sub-issues in the Status.
  readonly inStatus: (status: Status) => readonly number[];
  readonly tree: () => Tree;
};

export type KanbanRun = {
  // Refuses (throws) unless the root's Status allows the event. Then: R3 from In review closes the old take's PRs and reopens what it closed;
  // `branchOf` names the integration branch (after that); root to Agent working; Agent working sub-issues left by a killed process back to Ready for agent;
  // `work` (given the Kanban bound to the branch); root to In review when it opened a PR, else to Backlog with the reason.
  // A throw of `work` returns the Agent working sub-issues to Ready for agent and leaves the root in Agent working: `resume` continues from there.
  readonly run: (event: "take" | "resume", branchOf: () => string, work: (kanban: Kanban, branch: string) => Promise<RunResult>) => Promise<string>;
};

const WAIT_MS = 120_000;
const POLL_MS = 5_000;

// Sub-issues: GitHub caps a parent at 100. Items: the projects one issue is on.
const ITEMS = `projectItems(first: 10, includeArchived: false) { nodes { project { id } fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } } } }`;
const TREE = `query($owner: String!, $name: String!, $root: Int!) { repository(owner: $owner, name: $name) { issue(number: $root) { number ${ITEMS} subIssues(first: 100) { nodes { number ${ITEMS} } } } } }`;

const fieldsSchema = z.object({
  fields: z.array(z.object({ id: z.string(), name: z.string(), options: z.array(z.object({ id: z.string(), name: z.string() })).default([]) })),
});
const idSchema = z.object({ id: z.string() });
const prsSchema = z.array(z.object({ url: z.string() }));
const viewSchema = z.object({ state: z.string(), comments: z.array(z.object({ body: z.string() })) });

// Reads the Kanban and refuses (throws, naming what to fix) when it cannot run the machine.
export const openKanban = (workspace: Workspace, ref: KanbanRef, root: number): KanbanRun => {
  const { home } = workspace;
  const number = `${ref.number}`;
  const gh = (...args: readonly string[]): string => sh(home.path, "gh", ...args);
  const project = (...args: readonly string[]): string => gh("project", ...args, "--owner", ref.owner);
  const where = `${ref.owner}/${ref.number}`;

  const read = ((): { readonly projectId: string; readonly fieldId: string; readonly options: Readonly<Record<string, string>> } => {
    try {
      const { id } = idSchema.parse(JSON.parse(project("view", number, "--format", "json")));
      const field = fieldsSchema.parse(JSON.parse(project("field-list", number, "--format", "json"))).fields.find((entry) => entry.name === "Status");
      if (field === undefined) throw new Error("it has no Status field");
      return { projectId: id, fieldId: field.id, options: Object.fromEntries(field.options.map((option) => [option.name, option.id])) };
    } catch (error) {
      throw new Error(`The Kanban ${where} cannot be read: ${message(error)}. Check KANBAN_OWNER, KANBAN_NUMBER and GH_TOKEN: a classic token for a personal account's Kanban, a classic or fine-grained one for an organisation's, with the access the README names.`);
    }
  })();
  const problems = preflight(Object.keys(read.options));
  if (problems.length > 0) throw new Error(`The Kanban ${where} cannot run the factory:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);

  const slug = slugFromRemote(githubUrl(home.slug));
  // Fresh on every call: built-in workflows and humans move cards under the run.
  const tree = (): Tree => treeOf(gh("api", "graphql", "-f", `query=${TREE}`, "-f", `owner=${slug.owner}`, "-f", `name=${slug.name}`, "-F", `root=${root}`), read.projectId);
  const status = (issue: number): Status | null => tree().statuses.get(issue) ?? null;
  const subIssues = (): readonly number[] => tree().subIssues;
  const inStatus = (wanted: Status): readonly number[] => inStatusOf(tree(), wanted);

  // Adds the issue to the Kanban (an upsert); returns its item id.
  const add = (issue: number): string => idSchema.parse(JSON.parse(project("item-add", number, "--url", `https://github.com/${home.slug}/issues/${issue}`, "--format", "json"))).id;
  const put = (issue: number, to: Status): void => {
    gh("project", "item-edit", "--id", add(issue), "--project-id", read.projectId, "--field-id", read.fieldId, "--single-select-option-id", read.options[to]!);
  };
  const comment = (issue: number, body: string): void => {
    shIn(home.path, `${DISCLAIMER}\n\n${body}`, "gh", "issue", "comment", `${issue}`, "--repo", home.slug, "--body-file", "-");
  };
  // Waits until a built-in workflow shows the issue's `wanted` Status; throws naming `fix` when it never does.
  const waitFor = async (issue: number, wanted: Status, fix: string): Promise<void> => {
    const deadline = Date.now() + WAIT_MS;
    while (status(issue) !== wanted) {
      if (Date.now() > deadline) throw new Error(`#${issue} did not show ${wanted} on the Kanban: ${fix}.`);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  };
  const takeLine = (branch: string): string => `Take: \`${branch}\`.`;

  const kanbanOf = (branch: string): Kanban => {
    const move = async (issue: number, event: Event, note: string): Promise<boolean> => {
      if (issue === root) {
        if (note !== "" && (event === "merge conflict" || OUTCOMES.some((outcome) => outcome === event))) comment(issue, note);
        return true;
      }
      const action = next(status(issue), event);
      switch (action.type) {
        case "refuse":
          log.info(`  #${issue} ${event} refused: ${action.reason}`);
          return false;
        case "close":
          gh("issue", "close", `${issue}`, "--repo", home.slug, "--reason", action.reason, "--comment", [DISCLAIMER, note, takeLine(branch)].filter((part) => part !== "").join("\n\n"));
          await waitFor(issue, "Done", `switch on the built-in workflow "Item closed" (Status Done)`);
          log.info(`  #${issue} closed ${action.reason}`);
          return true;
        case "set":
          if (note !== "") comment(issue, note);
          put(issue, action.status);
          log.info(`  #${issue} -> ${action.status}`);
          return true;
        case "reopen":
          gh("issue", "reopen", `${issue}`, "--repo", home.slug);
          await waitFor(issue, "Ready for agent", `switch on the built-in workflow "Item reopened" (Status Ready for agent)`);
          log.info(`  #${issue} reopened`);
          return true;
      }
    };
    return { move, inStatus, tree };
  };

  const rootTarget = (event: Event): Status => {
    const action = next(status(root), event);
    if (action.type !== "set") throw new Error(`#${root} cannot ${event}: ${action.type === "refuse" ? action.reason : action.type}.`);
    return action.status;
  };
  const moveRoot = (event: Event): void => {
    const to = rootTarget(event);
    put(root, to);
    log.info(`#${root} -> ${to}`);
  };

  // R3 from In review: closes the old take's open PRs and reopens the sub-issues it closed (S7). Before the new take's branch is named:
  // an open PR of the old take stops it.
  const closeOldTake = async (): Promise<void> => {
    const old = latestTake(workspace, root).branch;
    for (const repo of workspace.repos) {
      const urls = prsSchema.parse(JSON.parse(sh(repo.path, "gh", "pr", "list", "--repo", repo.slug, "--head", old, "--state", "open", "--json", "url")));
      for (const { url } of urls) {
        sh(repo.path, "gh", "pr", "close", url, "--comment", `${DISCLAIMER}\n\nClosed: a new take of #${root} starts from scratch.`);
        log.info(`${url} closed`);
      }
    }
    const kanban = kanbanOf(old);
    for (const issue of subIssues()) {
      const view = viewSchema.parse(JSON.parse(gh("issue", "view", `${issue}`, "--repo", home.slug, "--json", "state,comments")));
      if (view.state === "CLOSED" && view.comments.some(({ body }) => body.split("\n").includes(takeLine(old)))) await kanban.move(issue, "retake", "");
    }
  };

  const run: KanbanRun["run"] = async (event, branchOf, work) => {
    const from = status(root);
    rootTarget(event);
    if (event === "take" && from === "In review") await closeOldTake();
    const branch = branchOf();
    const kanban = kanbanOf(branch);
    const sweep = async (): Promise<void> => {
      for (const issue of kanban.inStatus("Agent working")) await kanban.move(issue, "crashed", "");
    };
    moveRoot(event);
    await sweep();
    const result = await work(kanban, branch).catch(async (error: unknown) => {
      await sweep().catch((sweepError: unknown) => log.error(`Could not return the Agent working sub-issues: ${message(sweepError)}`));
      throw error;
    });
    if (result.pr) moveRoot("pr opened");
    else {
      moveRoot("run ended without pr");
      comment(root, `The run ended without a PR; this issue is back in Backlog.\n\n${result.text}`);
    }
    return result.text;
  };

  return { run };
};
