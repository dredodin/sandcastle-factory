import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item } from "./item.mjs";
import { issuesIn, mergeCommand, mergeCommitOf, mergeSubject, messagesFor } from "./merge-record.mjs";

const item = (issue: string): Item => ({ issue, work: "", source: "issue", repo: "app", title: "t", branch: "b" });
const commit = (i: Item): string => messagesFor(i, "int").join("\n\n");

test("issuesIn: reads back what messagesFor writes, deduplicated, first-merged order", () => {
  const messages = [commit(item("7")), commit(item("3")), commit(item("7")), mergeSubject("main", "int")];
  assert.deepEqual(issuesIn(messages), [7, 3]);
});

test("issuesIn: an issue item's merge message still reads as that issue after its subject was rewritten", () => {
  assert.deepEqual(issuesIn(["chore: merge login fix\n\nIssue: #7"]), [7]);
});

test("issuesIn: an older version's merge message reads as its issue", () => {
  assert.deepEqual(issuesIn(["SANDCASTLE: merge #7\n\nIssue: #7"]), [7]);
});

test("issuesIn: merging the default branch reads as no issue", () => {
  assert.deepEqual(issuesIn([mergeSubject("main", "int"), "SANDCASTLE: merge main"]), []);
});

test("messagesFor: git's standard subject, then the Issue line", () => {
  assert.deepEqual(messagesFor(item("7"), "int"), ["Merge branch 'b' into int", "Issue: #7"]);
});

test("messagesFor: an item without an issue records none; an issue item's merge reads back as its issue", () => {
  const work: Item = { issue: "", work: "fix", source: "review", repo: "app", title: "t", branch: "x-work-1" };
  assert.deepEqual(messagesFor(work, "int"), ["Merge branch 'x-work-1' into int"]);
  assert.deepEqual(issuesIn([messagesFor(work, "int").join("\n\n")]), []);
  assert.deepEqual(issuesIn([commit(item("9")), messagesFor(work, "int").join("\n\n")]), [9]);
});

test("mergeCommand: one -m per message, in order", () => {
  assert.equal(mergeCommand("b", ["Merge branch 'b' into int", "Issue: #7"]), `git merge --no-ff b -m "Merge branch 'b' into int" -m "Issue: #7"`);
});

test("mergeCommitOf: the merge commit that has the tip as a parent, else none", () => {
  const lines = ["aaa1111 p1 tip7", "bbb2222 p2 tipw", "ccc3333 p3 p4"];
  assert.equal(mergeCommitOf(lines, "tip7"), "aaa1111");
  assert.equal(mergeCommitOf(lines, "tipw"), "bbb2222");
  assert.equal(mergeCommitOf(lines, "aaa1111"), "");
  assert.equal(mergeCommitOf(lines, "tip70"), "");
});
