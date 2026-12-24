import assert from "node:assert/strict";
import { test } from "node:test";
import { workOf } from "./candidates.mjs";
import type { Tree } from "./kanban.mjs";

const alone: Tree = { subIssues: [], statuses: new Map([[1, "Agent working"]]) };
const state = { root: 1, tree: alone, rootMerged: false, worked: [], reports: new Map<string, string>(), openPrs: [] };
const rootItem = { issue: "1" };

test("workOf: a root without sub-issues, not worked, is the candidate", () => {
  assert.deepEqual(workOf(state), { candidates: [1], left: true });
});

test("workOf: the same root worked, nothing else: no work left", () => {
  assert.deepEqual(workOf({ ...state, worked: [{ issue: "" }, rootItem], reports: new Map([["app", ""]]) }), { candidates: [], left: false });
});

test("workOf: the same root merged before a resume: no work left", () => {
  assert.deepEqual(workOf({ ...state, rootMerged: true }), { candidates: [], left: false });
});

test("workOf: only work items worked: the root stays the candidate", () => {
  assert.deepEqual(workOf({ ...state, worked: [{ issue: "" }, { issue: "10" }] }), { candidates: [1], left: true });
});

test("workOf: a worked root with review findings: work left, the root no candidate", () => {
  assert.deepEqual(workOf({ ...state, worked: [rootItem], reports: new Map([["app", ""], ["lib", "- a.ts: fix"]]) }), { candidates: [], left: true });
});

test("workOf: a worked root with an open PR: work left, the root no candidate", () => {
  assert.deepEqual(workOf({ ...state, worked: [rootItem], openPrs: ["- `app`: https://github.com/o/app/pull/5"] }), { candidates: [], left: true });
});

test("workOf: a root with sub-issues, none ready: the root is never a candidate", () => {
  const tree: Tree = { subIssues: [2, 3], statuses: new Map([[1, "Agent working"], [2, "Backlog"], [3, "Done"]]) };
  assert.deepEqual(workOf({ ...state, tree }), { candidates: [], left: false });
});

test("workOf: a root with sub-issues: those in Ready for agent", () => {
  const tree: Tree = { subIssues: [2, 3, 4], statuses: new Map([[1, "Agent working"], [2, "Ready for agent"], [3, "Done"], [4, "Ready for agent"]]) };
  assert.deepEqual(workOf({ ...state, tree }), { candidates: [2, 4], left: true });
});
