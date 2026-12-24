import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "./item.mjs";
import { issuesIn, mergeCommand, mergeCommitOf, messagesFor } from "./merge-record.mjs";

const item = (issue: string): Item => ({ issue, work: "", source: "issue", repo: "app", title: "t", branch: "b" });
const commit = (i: Item): string => messagesFor(i).join("\n\n");

test("issuesIn: reads back what messagesFor writes, deduplicated, first-merged order", () => {
  const messages = [
    commit(item("7")),
    commit(item("3")),
    commit(item("7")),
    "SANDCASTLE: merge origin/main",
  ];
  assert.deepEqual(issuesIn(messages), [7, 3]);
});

test("issuesIn: messages with neither line are ignored", () => {
  assert.deepEqual(issuesIn(["SANDCASTLE: merge origin/main"]), []);
});

test("issuesIn: reads a message as already stored in git", () => {
  assert.deepEqual(issuesIn(["SANDCASTLE: merge #7\n\nIssue: #7"]), [7]);
});

test("messagesFor: subject then Issue trailer", () => {
  assert.deepEqual(messagesFor(item("7")), ["SANDCASTLE: merge #7", "Issue: #7"]);
});

test("messagesFor: an item without an issue records none; an issue item's merge reads back as its issue", () => {
  const work: Item = { issue: "", work: "fix", source: "review", repo: "app", title: "t", branch: "x-work-1" };
  assert.deepEqual(messagesFor(work), ["SANDCASTLE: merge work-1"]);
  assert.deepEqual(issuesIn([messagesFor(work).join("\n\n")]), []);
  assert.deepEqual(issuesIn([commit(item("9")), messagesFor(work).join("\n\n")]), [9]);
});

test("issuesIn: a subject line alone counts, and wins over a trailer after it", () => {
  assert.deepEqual(issuesIn(["SANDCASTLE: merge #7"]), [7]);
  assert.deepEqual(issuesIn(["SANDCASTLE: merge #7\n\nIssue: #3"]), [7]);
});

test("issuesIn: a subject line alone, or a trailer alone, names the issue, wherever it sits", () => {
  assert.deepEqual(issuesIn(["body\nSANDCASTLE: merge #8"]), [8]);
  assert.deepEqual(issuesIn(["SANDCASTLE: merge c5\n\nIssue: #3"]), [3]);
  assert.deepEqual(issuesIn(["Issue: #4"]), [4]);
});

test("mergeCommand: one -m per message, in order", () => {
  assert.equal(mergeCommand("b", ["SANDCASTLE: merge #7", "Issue: #7"]), 'git merge --no-ff b -m "SANDCASTLE: merge #7" -m "Issue: #7"');
});

test("mergeCommitOf: the hash of the merge commit carrying the item's subject, else none", () => {
  const work: Item = { issue: "", work: "w", source: "review", repo: "app", title: "t", branch: "int-work-1" };
  const lines = ["aaa1111 SANDCASTLE: merge #7", "bbb2222 SANDCASTLE: merge work-1", "ccc3333 SANDCASTLE: merge origin/main"];
  assert.equal(mergeCommitOf(lines, item("7")), "aaa1111");
  assert.equal(mergeCommitOf(lines, work), "bbb2222");
  assert.equal(mergeCommitOf(lines, item("70")), "");
});
