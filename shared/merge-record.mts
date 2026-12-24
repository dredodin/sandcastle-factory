import { hasIssue, type Item } from "./item.mjs";

const TRAILER = "Issue: #";

// Git's standard subject for merging `branch` into `into`.
export const mergeSubject = (branch: string, into: string): string => `Merge branch '${branch}' into ${into}`;

// The `-m` messages of an item's merge commit into `into`. An item without an issue records none: `Issue: #<root>` means the root was merged.
export const messagesFor = (item: Item, into: string): readonly string[] =>
  hasIssue(item) ? [mergeSubject(item.branch, into), `${TRAILER}${item.issue}`] : [mergeSubject(item.branch, into)];

// The short hash of the merge commit that has `tip` as a parent, among `<short hash> <parent hashes>` lines; "" when none has.
export const mergeCommitOf = (lines: readonly string[], tip: string): string =>
  lines.find((line) => line.split(" ").slice(1).includes(tip))?.split(" ")[0] ?? "";

// The merge command the merge script runs and the merge prompt lists, verbatim.
export const mergeCommand = (branch: string, messages: readonly string[]): string =>
  `git merge --no-ff ${branch} ${messages.map((m) => `-m "${m}"`).join(" ")}`;

// Issue numbers the `Issue: #<N>` lines of merge-commit messages record, each once, in first-seen order. Subjects are not read.
export const issuesIn = (messages: readonly string[]): readonly number[] => {
  const ids = messages.flatMap((message) => {
    const id = new RegExp(`^${TRAILER}([0-9]+)$`, "m").exec(message)?.[1];
    return id === undefined ? [] : [Number(id)];
  });
  return [...new Set(ids)];
};
