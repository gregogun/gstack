import assert from "node:assert/strict";
import { execFileSync, execSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { cleanRepo, listTemp, lsofInUse, renameInUse } from "../skills/housekeeping/scripts/clean-worktrees.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../skills/housekeeping/scripts/clean-worktrees.mjs");
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "clean-worktrees-test-")));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

Object.assign(process.env, { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com" });
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
const LATER = () => Date.now() + 48 * 60 * 60 * 1000;

/* A clone of a bare "owner/repo.git" with one worktree on branch `work`, two commits ahead of main. */
function setup() {
  const base = fs.mkdtempSync(path.join(tmp, "repo-"));
  const origin = path.join(base, "owner", "repo.git");
  const repo = path.join(base, "main");
  const tree = path.join(base, "work");
  git(base, "init", "-q", "--bare", "-b", "main", origin);
  git(base, "clone", "-q", origin, repo);
  git(repo, "checkout", "-q", "-b", "main");
  fs.writeFileSync(path.join(repo, ".gitignore"), "node_modules/\ndist/\nrenders/\n.env\n");
  git(repo, "add", ".");
  git(repo, "commit", "-qm", "start");
  git(repo, "push", "-q", "-u", "origin", "main");
  git(repo, "worktree", "add", "-q", "-b", "work", tree);
  const commits = ["one", "two"].map((name) => {
    fs.writeFileSync(path.join(tree, `${name}.txt`), name);
    git(tree, "add", ".");
    git(tree, "commit", "-qm", name);
    return git(tree, "rev-parse", "HEAD");
  });
  const head = commits.at(-1);
  git(tree, "push", "-q", "origin", "work", "work:refs/pull/7/head");
  return { repo, tree, head, commits };
}

const fakeGh = ({ head, commits }, state, headRefOid = head) => (args) => {
  if (args[1] === "view") return JSON.stringify({ commits: commits.map((oid) => ({ oid })) });
  return JSON.stringify(state ? [{ number: 7, state, headRefOid, url: "https://example.com/owner/repo/pull/7" }] : []);
};

const run = (s, state, options = {}) => cleanRepo(s.repo, { remove: true, ghRun: fakeGh(s, state), now: LATER(), ...options });
const hasBranch = (repo) => git(repo, "branch", "--list", "work") !== "";
const logFile = (repo) => path.join(repo, ".git", "clean-worktrees.log");

function assertKept(s, result, outcome, reason) {
  assert.equal(result.rows[0].outcome, outcome);
  assert.match(result.rows[0].reason, reason);
  assert.ok(fs.existsSync(path.join(s.tree, ".git")));
  assert.ok(hasBranch(s.repo));
}

function restore(s, row) {
  for (const command of row.restore) execSync(command, { stdio: "pipe" });
  assert.equal(git(s.tree, "rev-parse", "HEAD"), s.head);
  assert.equal(git(s.tree, "branch", "--show-current"), "work");
}

test("open PR: the worktree goes, the branch stays, and the logged command restores it", () => {
  const s = setup();
  const { rows, errors } = run(s, "OPEN");
  assert.deepEqual(errors, []);
  assert.equal(rows[0].outcome, "removed");
  assert.ok(!fs.existsSync(s.tree));
  assert.ok(hasBranch(s.repo));
  assert.ok(fs.readFileSync(logFile(s.repo), "utf8").includes(rows[0].restore[0]));
  restore(s, rows[0]);
});

test("merged PR: the worktree and branch go, and the logged commands bring both back", () => {
  const s = setup();
  git(s.repo, "push", "-q", "origin", ":work");
  const { rows } = run(s, "MERGED");
  assert.equal(rows[0].outcome, "removed");
  assert.ok(!fs.existsSync(s.tree));
  assert.ok(!hasBranch(s.repo));
  const log = fs.readFileSync(logFile(s.repo), "utf8");
  for (const command of rows[0].restore) assert.ok(log.includes(command));
  assert.match(rows[0].restore[0], /fetch origin pull\/7\/head$/);
  restore(s, rows[0]);
});

test("closed PR and no PR are kept and flagged", () => {
  for (const [state, reason] of [["CLOSED", /closed without a merge/], [null, /no pull request/]]) {
    const s = setup();
    assertKept(s, run(s, state), "flag", reason);
  }
});

test("a second run removes nothing and reports no errors", () => {
  const s = setup();
  run(s, "MERGED");
  assert.deepEqual(run(s, "MERGED"), { rows: [], errors: [] });
});

test("a commit inside the PR counts as on it, one beyond it does not", () => {
  const behind = setup();
  git(behind.tree, "reset", "-q", "--hard", behind.commits[0]);
  assert.equal(run(behind, "OPEN").rows[0].outcome, "removed");

  for (const [state, outcome] of [["OPEN", "keep"], ["MERGED", "flag"]]) {
    const ahead = setup();
    git(ahead.tree, "commit", "-q", "--allow-empty", "-m", "more");
    assertKept(ahead, run(ahead, state), outcome, /not on #7/);
  }

  const empty = setup();
  git(empty.tree, "reset", "-q", "--hard", "main");
  assertKept(empty, run(empty, "MERGED"), "flag", /not on #7/);
});

test("work that exists only in the folder keeps it", () => {
  const write = (dir, file) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), "x");
  };
  const cases = [
    [(s) => write(s.tree, "new.txt"), /1 uncommitted/],
    [(s) => write(s.tree, ".env"), /ignored files.*\.env/],
    [(s) => write(s.tree, "renders/a.png"), /ignored files.*renders/],
    [(s) => write(s.tree, "dist/.env.local"), /ignored files.*dist\/\.env\.local/],
    [(s) => (write(s.tree, "build/.env"), write(s.tree, "build/a.o")), /ignored files.*build\/\.env/, "*.o\n"],
    [(s) => write(s.tree, "bin/notes.local"), /ignored files.*bin\/notes\.local/, "*.local\n", "bin/run.sh"],
    [(s) => (git(s.tree, "update-index", "--skip-worktree", "one.txt"), write(s.tree, "one.txt")), /hidden from git status: one\.txt/],
  ];
  for (const [dirty, reason, exclude = "", tracked] of cases) {
    const s = setup();
    fs.appendFileSync(path.join(s.repo, ".git", "info", "exclude"), exclude);
    if (tracked) {
      write(s.tree, tracked);
      git(s.tree, "add", ".");
      git(s.tree, "commit", "-qm", "tracked");
      s.head = git(s.tree, "rev-parse", "HEAD");
    }
    dirty(s);
    assertKept(s, run(s, "MERGED"), "keep", reason);
  }
});

test("locked, recently active and current worktrees stay", () => {
  const locked = setup();
  git(locked.repo, "worktree", "lock", "--reason", "live copy", locked.tree);
  assertKept(locked, run(locked, "MERGED"), "keep", /locked: live copy/);

  const fresh = setup();
  assertKept(fresh, run(fresh, "OPEN", { now: Date.now() }), "keep", /active in the last 24 hours/);

  const current = setup();
  assertKept(current, run(current, "MERGED", { cwd: current.tree }), "keep", /working from it/);
});

test("a failed PR lookup removes nothing", () => {
  const s = setup();
  const result = run(s, "MERGED", { ghRun: () => { throw new Error("offline"); } });
  assertKept(s, result, "keep", /failed: offline/);
  assert.equal(result.errors.length, 1);
});

test("an in-use check that can't run removes nothing and says why", () => {
  const s = setup();
  const result = run(s, "MERGED", { inUse: () => { throw new Error("spawn lsof ENOENT"); } });
  assertKept(s, result, "keep", /in-use check could not run: spawn lsof ENOENT/);
  assert.match(result.errors[0].message, /lsof/);
  assert.ok(!fs.existsSync(logFile(s.repo)));
});

test("lsof output that misses this process counts as a failed check", () => {
  assert.throws(() => lsofInUse(tmp, () => ""), /did not list this process/);
  assert.equal(lsofInUse(tmp, () => `p${process.pid}\nn${path.join(tmp, "a")}\n`), true);
  assert.equal(lsofInUse(tmp, () => `p${process.pid}\nn${tmp}-other\n`), false);
});

test("a rename check that can't rename the folder back stops the run and says where it is", () => {
  const s = setup();
  let calls = 0;
  const rename = (from, to) => {
    if (calls++) throw Object.assign(new Error("busy"), { code: "EBUSY" });
    fs.renameSync(from, to);
  };
  const result = run(s, "MERGED", { inUse: (dir) => renameInUse(dir, rename) });
  assert.equal(result.stopped, true);
  assert.match(result.errors[0].message, /could not rename it back/);
  assert.ok(fs.existsSync(`${s.tree}.in-use-check`));
  assert.ok(hasBranch(s.repo));
});

test("a program running in the folder keeps it", async () => {
  const s = setup();
  fs.mkdirSync(path.join(s.tree, "node_modules"));
  const child = spawn(process.execPath, ["-e", "console.log(1);setTimeout(()=>{},60000)"], { cwd: path.join(s.tree, "node_modules") });
  await new Promise((resolve) => child.stdout.once("data", resolve));
  try {
    assertKept(s, run(s, "MERGED"), "keep", /a program is using it/);
  } finally {
    child.kill();
    await new Promise((resolve) => child.once("exit", resolve));
  }
});

test("a dry run changes nothing", () => {
  const s = setup();
  const snapshot = () => [git(s.repo, "worktree", "list"), git(s.repo, "for-each-ref"), fs.statSync(path.join(s.repo, ".git", "worktrees", "work", "index")).mtimeMs, fs.existsSync(logFile(s.repo))];
  fs.utimesSync(path.join(s.tree, "one.txt"), new Date(), new Date(Date.now() - 60_000));
  const before = snapshot();
  const inUse = () => assert.fail("a Windows dry run must not rename the folder");
  const { rows } = run(s, "MERGED", { remove: false, platform: "win32", inUse });
  assert.equal(rows[0].outcome, "remove");
  assert.match(rows[0].reason, /in-use not checked/);
  assert.deepEqual(snapshot(), before);
});

for (const where of ["node_modules", "node_modules/shared", "packages/a/node_modules/shared", "dist/shared"]) {
  test(`a linked folder at ${where} loses the link and keeps the target`, () => {
    const s = setup();
    fs.appendFileSync(path.join(s.repo, ".git", "info", "exclude"), "node_modules\n");
    const shared = path.join(path.dirname(s.repo), "shared");
    fs.mkdirSync(shared);
    fs.writeFileSync(path.join(shared, "keep.txt"), "keep");
    fs.mkdirSync(path.dirname(path.join(s.tree, where)), { recursive: true });
    fs.symlinkSync(shared, path.join(s.tree, where), "junction");
    assert.equal(run(s, "MERGED").rows[0].outcome, "removed");
    assert.equal(fs.readFileSync(path.join(shared, "keep.txt"), "utf8"), "keep");
  });
}

test("a linked folder outside the rebuildable ones never loses its target", () => {
  const s = setup();
  const shared = path.join(path.dirname(s.repo), "shared");
  fs.mkdirSync(shared);
  fs.writeFileSync(path.join(shared, "keep.txt"), "keep");
  fs.symlinkSync(shared, path.join(s.tree, "link"), "junction");
  assertKept(s, run(s, "MERGED"), "keep", /uncommitted|links to other folders/);
  assert.equal(fs.readFileSync(path.join(shared, "keep.txt"), "utf8"), "keep");
});

test("old temp folders are listed with the worktrees they hold", () => {
  const s = setup();
  const root = path.join(path.dirname(s.repo), "claude");
  const plain = path.join(root, "project", "plain");
  const holder = path.join(root, "project", "holder");
  fs.mkdirSync(plain, { recursive: true });
  const nested = path.join(holder, "scratchpad", "wt");
  git(s.repo, "worktree", "add", "-q", "--detach", nested);
  const { rows } = listTemp([root], { days: 1, now: LATER() });
  const row = (dir) => rows.find((r) => r.path === dir);
  assert.deepEqual(row(plain).worktrees, []);
  assert.deepEqual(row(holder).worktrees, [nested]);
  assert.deepEqual(listTemp([root], { days: 1 }).rows, []);
  assert.ok(fs.existsSync(nested));
});

test("the command line rejects unknown flags and --help does nothing else", () => {
  const s = setup();
  const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: s.repo, encoding: "utf8" });
  for (const args of [["--delete", "--dry-run"], ["--delete", "-n"], ["--delete", "--idle-hours", "soon"]]) {
    const result = cli(...args);
    assert.equal(result.status, 2, args.join(" "));
    assert.equal(result.stdout, "");
  }
  const help = cli("--delete", "--help");
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage:/);
  assert.ok(fs.existsSync(s.tree) && !fs.existsSync(logFile(s.repo)));
});

test("--json prints the report shape", () => {
  const s = setup();
  git(s.tree, "checkout", "-q", "--detach");
  const result = spawnSync(process.execPath, [SCRIPT, "--json", "--temp", path.join(tmp, "none"), s.repo], { encoding: "utf8" });
  const report = JSON.parse(result.stdout);
  assert.equal(report.mode, "dry-run");
  assert.deepEqual(report.worktrees, [{ repo: s.repo, path: s.tree, branch: null, head: s.head, pr: null, outcome: "flag", reason: "not on a branch" }]);
});
