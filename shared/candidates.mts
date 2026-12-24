import { hasIssue, type Item } from "./item.mjs";
import type { Tree } from "./kanban.mjs";

// What a cycle may plan, and whether anything is left to plan: a candidate, review findings the plan has not read, or an open PR (it may carry comments).
// Candidates: the sub-issues in Ready for agent; a root without sub-issues is its own, unless it was already worked:
// merged when the run started (`rootMerged`), or among the items the run `worked`, whatever their end (planning it again would repeat the same end).
export const workOf = (state: {
  readonly root: number;
  readonly tree: Tree;
  readonly rootMerged: boolean;
  readonly worked: readonly Pick<Item, "issue">[];
  readonly reports: ReadonlyMap<string, string>;
  readonly openPrs: readonly string[];
}): { readonly candidates: readonly number[]; readonly left: boolean } => {
  const { root, tree, rootMerged, worked, reports, openPrs } = state;
  const rootWorked = rootMerged || worked.some((item) => hasIssue(item) && Number(item.issue) === root);
  const alone = rootWorked ? [] : [root];
  const candidates = tree.subIssues.length > 0 ? tree.subIssues.filter((issue) => tree.statuses.get(issue) === "Ready for agent") : alone;
  const findings = [...reports.values()].some((report) => report !== "");
  return { candidates, left: candidates.length > 0 || findings || openPrs.length > 0 };
};
