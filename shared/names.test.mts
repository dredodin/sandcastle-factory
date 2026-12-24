import assert from "node:assert/strict";
import { test } from "node:test";
import { deepVerifyCommand, enrichPrCommand, imageName, isCloneRoot, logFileName, slugFromRemote } from "./names.mjs";

test("deepVerifyCommand: script in the repo's folder", () => {
  assert.equal(deepVerifyCommand("app", "origin/main"), "bash .sandcastle/repos/app/deep-verify.sh origin/main");
});

test("enrichPrCommand: script in the repo's folder, base branch as $1", () => {
  assert.equal(enrichPrCommand("app", "origin/main"), "bash .sandcastle/repos/app/enrich-pr.sh origin/main");
});

test("slugFromRemote: https, ssh, with and without .git", () => {
  const slug = { owner: "acme", name: "hub" };
  assert.deepEqual(slugFromRemote("https://github.com/acme/hub.git"), slug);
  assert.deepEqual(slugFromRemote("https://github.com/acme/hub"), slug);
  assert.deepEqual(slugFromRemote("git@github.com:acme/hub.git\n"), slug);
  assert.deepEqual(slugFromRemote("ssh://git@github.com/acme/hub.git"), slug);
  assert.deepEqual(slugFromRemote("https://x-access-token:abc@github.com/acme/a.b"), { owner: "acme", name: "a.b" });
});

test("slugFromRemote: another host throws", () => {
  assert.throws(() => slugFromRemote("https://gitlab.com/acme/hub.git"), /GitHub/);
});

test("imageName: home and repo, lower case", () => {
  assert.equal(imageName("hub", "app"), "sandcastle:hub-app");
  assert.equal(imageName("Hub", "App"), "sandcastle:hub-app");
});

test("logFileName: the number pads to three digits, so names sort in order", () => {
  assert.equal(logFileName(2, "implement-223", "app"), "002-implement-223-app.log");
});

test("isCloneRoot: only an empty prefix, a clone's root, is fine", () => {
  assert.equal(isCloneRoot(""), true);
  assert.equal(isCloneRoot(null), false);
  assert.equal(isCloneRoot("src/"), false);
});
