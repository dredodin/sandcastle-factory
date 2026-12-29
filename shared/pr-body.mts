// Pure assembly of the run's part of every PR body.
import { z } from "zod";
import type { Item } from "./item.mjs";
import { inStatusOf, type Tree } from "./kanban.mjs";
import { githubUrl } from "./names.mjs";
import type { ReviewRecord } from "./record.mjs";
import { escapeRegExp } from "./regexp.mjs";
import { PHASES, type Phase, type PhaseSetting } from "./env.mjs";

export type Pr = {
  readonly repo: string;
  readonly url: string;
  // Sub-issues merged into this PR's branch, the root left out.
  readonly issues: readonly number[];
};

// A repo the run planned work in but that got no PR; `open` are its planned issues that stay open.
export type NoPr = { readonly repo: string; readonly open: readonly number[] };

export type RootRef = { readonly homeSlug: string; readonly root: number };

export type BlockedBy = Readonly<Record<number, readonly number[]>>;

const START = "<!-- sandcastle-run -->";
const END = "<!-- /sandcastle-run -->";

const blockedBySchema = z.object({ blockedBy: z.object({ nodes: z.array(z.object({ number: z.number() })) }) });

// Blocker numbers from `gh issue view --json blockedBy`.
export const blockersFromJson = (json: string): readonly number[] => blockedBySchema.parse(JSON.parse(json)).blockedBy.nodes.map((blocker) => blocker.number);

// `acme/app#12` for a PR URL, the URL itself for anything else.
export const prRef = (url: string): string => {
  const match = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/([0-9]+)$/.exec(url);
  return match === null ? url : `${match[1]}#${match[2]}`;
};

// PRs in the order they must merge: a PR whose issue is blocked by an issue of another PR comes after it.
// Ties and cycles keep the given order.
export const mergeOrder = (prs: readonly Pr[], blockedBy: BlockedBy): readonly Pr[] => {
  const dependsOn = (pr: Pr, other: Pr): boolean =>
    pr !== other && pr.issues.some((issue) => blockedBy[issue]?.some((blocker) => other.issues.includes(blocker)) ?? false);
  const place = (placed: readonly Pr[], left: readonly Pr[]): readonly Pr[] => {
    const [first] = left;
    if (first === undefined) return placed;
    const next = left.find((pr) => left.every((other) => !dependsOn(pr, other))) ?? first;
    return place([...placed, next], left.filter((pr) => pr !== next));
  };
  return place([], prs);
};

// The repos the run planned issues in that got no PR, each with its planned issues, which stay open.
export const reposWithoutPr = (planned: readonly Pick<Item, "repo" | "issue">[], prRepos: readonly string[]): readonly NoPr[] =>
  [...new Set(planned.map((item) => item.repo))]
    .filter((repo) => !prRepos.includes(repo))
    .map((repo) => ({
      repo,
      open: [...new Set(planned.filter((item) => item.repo === repo).map((item) => Number(item.issue)))],
    }));

const issueList = (issues: readonly number[]): string => issues.map((id) => `#${id}`).join(", ");

// The findings the run left unsettled, one line each: left over (cannot finish, merge conflict) and rejected with the reason.
// Fixed findings are in the diff, the reports in the run's logs; nothing unsettled is no section.
export const reviewSection = (repo: string, review: ReviewRecord): string => {
  const line = (text: string): string => text.replace(/\n[\s\S]*$/, "");
  const mine = (entry: { readonly item: Item }): boolean => entry.item.repo === repo && entry.item.source === "review";
  // Settled per finding: a left-over is dropped when the same work later merged or ended otherwise. One left over twice shows once.
  const entries = [...review.merged.map((entry) => ({ ...entry, end: "merged" })), ...review.ended].filter(mine);
  const same = (a: Item, b: Item): boolean => a.work === b.work || a.branch === b.branch;
  const leftOver = review.ended
    .filter((entry) => mine(entry) && (entry.end === "cannot finish" || entry.end === "merge conflict"))
    .filter((entry, index, all) => !all.slice(index + 1).some((later) => same(later.item, entry.item)))
    .filter((entry) => !entries.some((later) => later.pass > entry.pass && same(later.item, entry.item) && later.end !== "cannot finish" && later.end !== "merge conflict"))
    .map(({ item, end }) => `- Left over: ${item.title} (${end})`);
  const rejections = review.rejected.filter((rejection) => rejection.repo === repo);
  const rejected = rejections
    .filter((rejection, index) => !rejections.slice(index + 1).some((later) => later.finding === rejection.finding))
    .map(({ finding, reason }) => `- Rejected: ${line(finding)} — ${line(reason)}`);
  const lines = [...leftOver, ...rejected];
  return lines.length === 0 ? "" : ["## Review", "", ...lines].join("\n");
};

// One line naming the model each phase ran with.
export const modelsLine = (phases: Readonly<Record<Phase, PhaseSetting>>): string =>
  `Models: ${PHASES.map((phase) => `${phase} \`${phases[phase].model}\` (${phases[phase].provider}, ${phases[phase].effort})`).join(", ")}.`;

const deliveredAll = (tree: Tree, noPr: readonly NoPr[]): boolean =>
  tree.subIssues.length === 0 ? noPr.length === 0 : inStatusOf(tree, "Done").length === tree.subIssues.length;

// The block every PR of the run ends with: the models line, the references to the root and the sub-issues merged into `self`
// (plain), the run's PR list when it has several PRs or a repo left out, and the sub-issues left in Backlog, which this run did not deliver.
// Closes by full URL: a Jira autolink can eat `owner/repo#N`.
export const runBlock = (models: string, { homeSlug, root }: RootRef, self: Pr, prs: readonly Pr[], noPr: readonly NoPr[], blockedBy: BlockedBy, tree: Tree, review: string): string => {
  const several = prs.length > 1 || noPr.length > 0;
  const references = [root, ...self.issues].map((issue) => `${homeSlug}#${issue}`).join(", ");
  const order = mergeOrder(prs, blockedBy);
  const closes = deliveredAll(tree, noPr) && order.at(-1) === self;
  const backlog = inStatusOf(tree, "Backlog");
  const run = [
          "",
          "## Run",
          "",
          `References: ${references}.`,
          ...(closes ? ["", `Closes ${githubUrl(homeSlug)}/issues/${root}`] : []),
          ...(several
            ? [
                "",
                `One change over several repos, root ${homeSlug}#${root}. Merge in this order:`,
                "",
                ...order.map((pr, index) => `${index + 1}. ${prRef(pr.url)} (${pr.repo})`),
                ...noPr.map((entry) => `\nNo PR in \`${entry.repo}\`: no commits. Still open: ${issueList(entry.open)}.`),
              ]
            : []),
          ...(backlog.length > 0 ? [`\nLeft in Backlog, not delivered: ${issueList(backlog)}.`] : []),
  ];
  return [START, models, ...run, ...(review === "" ? [] : ["", review]), END].join("\n");
};

// The body with the run block replaced, or appended on a first pass. A line of the agent's that only closes the root goes:
// the run block alone decides whether this PR closes it. `prSlug`: the PR's repo; outside the home repo a bare `#N` is that repo's own issue.
export const withRunBlock = (body: string, block: string, { homeSlug, root }: RootRef, prSlug: string): string => {
  const refs = [`${homeSlug}#${root}`, `${githubUrl(homeSlug)}/issues/${root}`, `#${root}`].filter((ref) => prSlug === homeSlug || !ref.startsWith("#"));
  const rootRef = refs.map(escapeRegExp).join("|");
  const closing = new RegExp(`^[ \\t]*([-*+][ \\t]+)?(close[sd]?|fix(e[sd])?|resolve[sd]?):?[ \\t]+(${rootRef})\\.?[ \\t]*(\\r?\\n|$)`, "gim");
  const stripped = body.replace(new RegExp(`\\n*${START}[\\s\\S]*?${END}\\n*`), "\n").replace(closing, "").trimEnd();
  return `${stripped}\n\n${block}\n`;
};
