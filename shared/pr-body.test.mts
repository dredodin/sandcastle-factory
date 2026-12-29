import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "./item.mjs";
import type { Tree } from "./kanban.mjs";
import type { ReviewRecord } from "./record.mjs";
import type { Status } from "./status.mjs";
import { blockersFromJson, mergeOrder, modelsLine, prRef, reposWithoutPr, reviewSection, runBlock, withRunBlock, type Pr, type RootRef } from "./pr-body.mjs";

const hub: Pr = { repo: "hub", url: "https://github.com/acme/hub/pull/9", issues: [3] };
const app: Pr = { repo: "app", url: "https://github.com/acme/app/pull/12", issues: [4, 5] };
const lib: Pr = { repo: "lib", url: "https://github.com/acme/lib/pull/2", issues: [6] };

const treeOf = (statuses: Readonly<Record<number, Status | null>>): Tree => ({
  subIssues: Object.keys(statuses).map(Number),
  statuses: new Map(Object.entries(statuses).map(([issue, status]) => [Number(issue), status])),
});
// A sub-issue still in work: no PR closes the root.
const pending = treeOf({ 3: "Agent working" });
const allDone = treeOf({ 3: "Done", 4: "Done", 5: "Done" });
const ROOT: RootRef = { homeSlug: "acme/hub", root: 7 };
const CLOSES = "Closes https://github.com/acme/hub/issues/7";

test("blockersFromJson: numbers of gh's blockedBy nodes", () => {
  assert.deepEqual(blockersFromJson('{"blockedBy":{"nodes":[{"number":4},{"number":9}],"totalCount":2}}'), [4, 9]);
  assert.deepEqual(blockersFromJson('{"blockedBy":{"nodes":[],"totalCount":0}}'), []);
  assert.throws(() => blockersFromJson('{"blockedBy":[{"number":4}]}'));
});

test("prRef: owner/repo#n from a PR URL", () => {
  assert.equal(prRef("https://github.com/acme/app/pull/12"), "acme/app#12");
  assert.equal(prRef("https://example.com/x"), "https://example.com/x");
});

test("mergeOrder: no blocking keeps the order", () => {
  assert.deepEqual(mergeOrder([hub, app, lib], {}), [hub, app, lib]);
});

test("mergeOrder: a blocked issue's PR comes after its blocker's PR", () => {
  assert.deepEqual(mergeOrder([hub, app], { 3: [5] }), [app, hub]);
  assert.deepEqual(mergeOrder([hub, app], { 3: [99, 5] }), [app, hub]);
});

test("mergeOrder: chains resolve, blockers outside the run and inside one PR are ignored", () => {
  assert.deepEqual(mergeOrder([hub, app, lib], { 3: [6], 6: [4], 4: [5], 5: [99] }), [app, lib, hub]);
});

test("mergeOrder: a cycle keeps the given order", () => {
  assert.deepEqual(mergeOrder([hub, app], { 3: [4], 4: [3] }), [hub, app]);
});

test("modelsLine: every phase's model, provider and effort, in phase order", () => {
  const claude = { provider: "claudeCode", model: "opus", effort: "high" } as const;
  assert.equal(
    modelsLine({ PR: claude, PLAN: claude, MERGE: claude, REVIEW: claude, IMPLEMENT: { provider: "copilot", model: "gpt-5.5", effort: "low" } }),
    "Models: PLAN `opus` (claudeCode, high), IMPLEMENT `gpt-5.5` (copilot, low), REVIEW `opus` (claudeCode, high), MERGE `opus` (claudeCode, high), PR `opus` (claudeCode, high).",
  );
});

test("runBlock: a single PR references the root and its merged sub-issues by full slug", () => {
  assert.equal(
    runBlock("Models: m.", ROOT, hub, [hub], [], {}, pending, ""),
    "<!-- sandcastle-run -->\nModels: m.\n\n## Run\n\nReferences: acme/hub#7, acme/hub#3.\n<!-- /sandcastle-run -->",
  );
});

test("runBlock: each PR references only its own sub-issues; the PR list is in merge order, with the repo without a PR", () => {
  const block = runBlock("Models: m.", ROOT, app, [hub, app], [{ repo: "lib", open: [6, 8] }], { 3: [5] }, pending, "");
  assert.equal(
    block,
    [
      "<!-- sandcastle-run -->",
      "Models: m.",
      "",
      "## Run",
      "",
      "References: acme/hub#7, acme/hub#4, acme/hub#5.",
      "",
      "One change over several repos, root acme/hub#7. Merge in this order:",
      "",
      "1. acme/app#12 (app)",
      "2. acme/hub#9 (hub)",
      "",
      "No PR in `lib`: no commits. Still open: #6, #8.",
      "<!-- /sandcastle-run -->",
    ].join("\n"),
  );
  assert.doesNotMatch(runBlock("Models: m.", ROOT, hub, [hub, app], [], {}, pending, ""), /hub#4/);
});

test("runBlock: work not delivered is no closing keyword", () => {
  const keyword = /\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\b/i;
  assert.doesNotMatch(runBlock("Models: m.", ROOT, app, [hub, app], [], {}, treeOf({ 3: "Done", 4: "Backlog" }), ""), keyword);
  assert.doesNotMatch(runBlock("Models: m.", ROOT, hub, [hub], [], {}, treeOf({ 3: "Done", 4: "Ready for agent" }), ""), keyword);
  assert.doesNotMatch(runBlock("Models: m.", ROOT, hub, [hub], [], {}, treeOf({ 3: "Done", 4: null }), ""), keyword);
});

test("runBlock: one PR, everything delivered, closes the root by full URL", () => {
  assert.equal(
    runBlock("Models: m.", ROOT, hub, [hub], [], {}, allDone, ""),
    `<!-- sandcastle-run -->\nModels: m.\n\n## Run\n\nReferences: acme/hub#7, acme/hub#3.\n\n${CLOSES}\n<!-- /sandcastle-run -->`,
  );
});

test("runBlock: several PRs, only the last in merge order closes the root", () => {
  assert.match(runBlock("Models: m.", ROOT, hub, [hub, app], [], { 3: [5] }, allDone, ""), new RegExp(`References: acme/hub#7, acme/hub#3\\.\n\n${CLOSES}\n\nOne change`));
  assert.doesNotMatch(runBlock("Models: m.", ROOT, app, [hub, app], [], { 3: [5] }, allDone, ""), /Closes/);
  assert.doesNotMatch(runBlock("Models: m.", ROOT, hub, [hub, app], [], {}, allDone, ""), /Closes/);
});

test("runBlock: all sub-issues Done, a planned repo without a PR still closes the root", () => {
  assert.match(runBlock("Models: m.", ROOT, hub, [hub], [{ repo: "lib", open: [6] }], {}, allDone, ""), new RegExp(CLOSES));
});

test("runBlock: a root without sub-issues closes only when every planned repo got a PR", () => {
  assert.match(runBlock("Models: m.", ROOT, hub, [hub], [], {}, treeOf({}), ""), new RegExp(CLOSES));
  assert.doesNotMatch(runBlock("Models: m.", ROOT, hub, [hub], [{ repo: "lib", open: [7] }], {}, treeOf({}), ""), /Closes/);
});

test("runBlock: one PR and a repo left without one still list the PR", () => {
  assert.match(runBlock("Models: m.", ROOT, hub, [hub], [{ repo: "lib", open: [6] }], {}, pending, ""), /1\. acme\/hub#9 \(hub\)\n\nNo PR in `lib`/);
});

test("runBlock: several PRs with nothing left out still list the merge order", () => {
  assert.match(runBlock("Models: m.", ROOT, hub, [hub, app], [], {}, pending, ""), /1\. acme\/hub#9 \(hub\)\n2\. acme\/app#12 \(app\)/);
});

test("runBlock: sub-issues left in Backlog are listed, even for a single PR", () => {
  assert.match(runBlock("Models: m.", ROOT, hub, [hub], [], {}, treeOf({ 4: "Backlog", 9: "Backlog", 3: "Done" }), ""), /References: acme\/hub#7, acme\/hub#3\.\n\nLeft in Backlog, not delivered: #4, #9\.\n</);
  assert.match(runBlock("Models: m.", ROOT, hub, [hub, app], [], {}, treeOf({ 3: "Done", 4: "Backlog" }), ""), /2\. acme\/app#12 \(app\)\n\nLeft in Backlog, not delivered: #4\.\n</);
});

test("reposWithoutPr: repos with planned work and no PR, with their issues once each", () => {
  const planned = [
    { repo: "hub", issue: "3" },
    { repo: "lib", issue: "6" },
    { repo: "lib", issue: "7" },
    { repo: "lib", issue: "6" },
    { repo: "web", issue: "8" },
  ];
  assert.deepEqual(reposWithoutPr(planned, ["hub", "web"]), [{ repo: "lib", open: [6, 7] }]);
});

test("reposWithoutPr: a repo without planned work is never listed", () => {
  assert.deepEqual(reposWithoutPr([{ repo: "app", issue: "4" }], ["app"]), []);
});

test("withRunBlock: appends once, then replaces its own earlier block", () => {
  const first = withRunBlock("Body\n\nFixes nothing", "<!-- sandcastle-run -->\nA\n<!-- /sandcastle-run -->", ROOT, "acme/hub");
  assert.equal(first, "Body\n\nFixes nothing\n\n<!-- sandcastle-run -->\nA\n<!-- /sandcastle-run -->\n");
  const second = withRunBlock(first, "<!-- sandcastle-run -->\nB\n<!-- /sandcastle-run -->", ROOT, "acme/hub");
  assert.equal(second, "Body\n\nFixes nothing\n\n<!-- sandcastle-run -->\nB\n<!-- /sandcastle-run -->\n");
});

test("withRunBlock: an old block amid the body is cut out, the new one goes last", () => {
  assert.equal(withRunBlock("Body\n\n<!-- sandcastle-run -->\nA\n<!-- /sandcastle-run -->\n\nTail", "B", ROOT, "acme/hub"), "Body\nTail\n\nB\n");
});

test("withRunBlock: the agent's evidence and its image links stay as they are", () => {
  const body = "## Evidence\n\n| file | % |\n| - | - |\n| a.ts | 90 |\n\n![plot](https://github.com/user-attachments/assets/1)";
  assert.equal(withRunBlock(body, "B", ROOT, "acme/hub"), `${body}\n\nB\n`);
});

test("withRunBlock: a block that closed the root, replaced by one that does not, leaves no closing line", () => {
  const closing = runBlock("Models: m.", ROOT, hub, [hub], [], {}, allDone, "");
  const open = runBlock("Models: m.", ROOT, hub, [hub], [], {}, pending, "");
  assert.doesNotMatch(withRunBlock(withRunBlock("Body", closing, ROOT, "acme/hub"), open, ROOT, "acme/hub"), /Closes/);
});

test("withRunBlock: the agent's lines closing the root go, the rest stays", () => {
  const body = ["Intro", "Closes #7", "fixes: acme/hub#7", "  Resolved https://github.com/acme/hub/issues/7  ", "- Closes #7.", "Closes #70", "Closes acme/app#7", "This closes #7 once merged.", "Tail"].join("\n");
  assert.equal(withRunBlock(body, "B", ROOT, "acme/hub"), "Intro\nCloses #70\nCloses acme/app#7\nThis closes #7 once merged.\nTail\n\nB\n");
  assert.equal(withRunBlock("Body\n\nCloses #7", "B", ROOT, "acme/hub"), "Body\n\nB\n");
});

test("withRunBlock: in an app repo's PR a bare #N is the app's own issue and stays", () => {
  const body = ["Closes #7", "Closes acme/hub#7", "Closes https://github.com/acme/hub/issues/7", "Tail"].join("\n");
  assert.equal(withRunBlock(body, "B", ROOT, "acme/app"), "Closes #7\nTail\n\nB\n");
});

test("withRunBlock: a closing line ending in CRLF goes whole", () => {
  assert.equal(withRunBlock("Intro\r\nCloses #7\r\nTail", "B", ROOT, "acme/hub"), "Intro\r\nTail\n\nB\n");
});

const work = (repo: string, text: string, source: Item["source"] = "review"): Item => ({ issue: "", work: text, source, repo, title: text.replace(/\n[\s\S]*$/, ""), branch: `b-${text}` });
const none: ReviewRecord = { rejected: [], merged: [], ended: [] };

test("reviewSection: only left over and rejected findings, one line each; no report, no fixed", () => {
  const review: ReviewRecord = {
    merged: [{ item: work("app", "a.ts: guard nulls"), commit: "c1", pass: 2 }],
    ended: [
      { item: work("app", "c.ts: rename\nand d.ts"), end: "merge conflict", pass: 2 },
      { item: work("app", "e.ts"), end: "already done", pass: 2 },
      { item: work("app", "f.ts"), end: "cannot finish", pass: 2 },
      { item: work("lib", "g.ts"), end: "cannot finish", pass: 2 },
      { item: work("app", "h.ts", "comment"), end: "cannot finish", pass: 2 },
    ],
    rejected: [{ repo: "app", finding: "b.ts: use any", reason: "ADR-0001" }, { repo: "lib", finding: "y", reason: "r" }],
  };
  assert.equal(
    reviewSection("app", review),
    ["## Review", "", "- Left over: c.ts: rename (merge conflict)", "- Left over: f.ts (cannot finish)", "- Rejected: b.ts: use any — ADR-0001"].join("\n"),
  );
});

test("reviewSection: a left-over stays until that finding itself is settled; one left over twice shows once", () => {
  const review: ReviewRecord = {
    ...none,
    ended: [
      { item: work("app", "old"), end: "cannot finish", pass: 1 },
      { item: work("app", "again"), end: "merge conflict", pass: 1 },
      { item: work("app", "again"), end: "merge conflict", pass: 2 },
      { item: work("app", "fixed"), end: "cannot finish", pass: 1 },
    ],
    merged: [{ item: work("app", "fixed"), commit: "c", pass: 2 }, { item: work("app", "new"), commit: "c", pass: 2 }],
  };
  assert.equal(reviewSection("app", review), "## Review\n\n- Left over: old (cannot finish)\n- Left over: again (merge conflict)");
  const rejectedLater: ReviewRecord = { ...none, ended: [{ item: work("app", "old"), end: "cannot finish", pass: 1 }], rejected: [{ repo: "app", finding: "x", reason: "r" }] };
  assert.equal(reviewSection("app", rejectedLater), "## Review\n\n- Left over: old (cannot finish)\n- Rejected: x — r");
});

test("reviewSection: a finding rejected twice shows once with the latest reason", () => {
  const rejected = [{ repo: "app", finding: "x", reason: "r1" }, { repo: "app", finding: "x", reason: "r2" }];
  assert.equal(reviewSection("app", { ...none, rejected }), "## Review\n\n- Rejected: x — r2");
});

test("reviewSection: other repos' and comment items do not move the last pass", () => {
  const review: ReviewRecord = {
    ...none,
    ended: [{ item: work("app", "a"), end: "cannot finish", pass: 1 }],
    merged: [{ item: work("lib", "b"), commit: "c", pass: 3 }, { item: work("app", "c", "comment"), commit: "c", pass: 3 }],
  };
  assert.equal(reviewSection("app", review), "## Review\n\n- Left over: a (cannot finish)");
});

test("reviewSection: a rejected finding and its reason show their first line whole", () => {
  const long = "x".repeat(300);
  const rejected = [{ repo: "app", finding: `${long}\nmore`, reason: `${long}\nmore` }];
  assert.equal(reviewSection("app", { ...none, rejected }), `## Review\n\n- Rejected: ${long} — ${long}`);
});

test("reviewSection: everything fixed or nothing found is no section", () => {
  assert.equal(reviewSection("app", none), "");
  const review: ReviewRecord = {
    ...none,
    merged: [{ item: work("app", "f"), commit: "c", pass: 1 }],
    ended: [{ item: work("app", "d"), end: "done without code", pass: 1 }, { item: work("app", "e"), end: "already done", pass: 1 }],
  };
  assert.equal(reviewSection("app", review), "");
});

test("runBlock: the review section ends the block", () => {
  assert.equal(runBlock("Models: m.", ROOT, hub, [hub], [], {}, pending, "## Review"), "<!-- sandcastle-run -->\nModels: m.\n\n## Run\n\nReferences: acme/hub#7, acme/hub#3.\n\n## Review\n<!-- /sandcastle-run -->");
});
