#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const USAGE = `Usage: clean-worktrees.mjs [options] [repo-path...]

Reports which linked worktrees are finished. Changes nothing without --delete.
repo-path defaults to the current repo.

  --delete          remove finished worktrees, and the branch of a merged one
  --only <path>     consider only this worktree (may repeat)
  --idle-hours <n>  keep a worktree with file or git activity in the last n hours (default 24)
  --temp <dir>      list old session folders under <dir>/<project>/<session> (may repeat;
                    default: the claude folders in $CLAUDE_CODE_TMPDIR and the OS temp folder)
  --temp-days <n>   list a session folder after n days without a change (default 7)
  --json            print one JSON object
  --help            print this and do nothing else

Exit code: 0 done, 1 a check or removal failed, 2 bad arguments.
To keep a worktree for good: git worktree lock --reason "why" <path>`;

const HOUR = 60 * 60 * 1000;
const REBUILDABLE = /(^|.*\/)(node_modules|dist|build|obj|bin|coverage|__pycache__|\.next|\.astro|\.turbo|\.cache|\.ruff_cache|\.pytest_cache)(\/|$)|\.tsbuildinfo$/;
const SECRET = /^\.env|\.(pem|key)$/;

export function decide(facts, { idleHours }) {
  const keep = (reason) => ({ outcome: "keep", reason });
  const flag = (reason) => ({ outcome: "flag", reason });
  const some = (list) => list.slice(0, 3).join(", ");
  const { pr } = facts;
  if (facts.primary) return keep("primary checkout");
  if (facts.current) return keep("this run is working from it");
  if (facts.locked) return keep(`locked: ${facts.locked}`);
  if (facts.missing) return keep("its folder is gone; run git worktree prune");
  if (!facts.branch) return flag("not on a branch");
  if (!pr) return flag("no pull request");
  if (pr.state === "CLOSED") return flag(`#${pr.number} was closed without a merge`);
  if (!pr.hasHead) return (pr.state === "OPEN" ? keep : flag)(`has commits that are not on #${pr.number}`);
  if (facts.uncommitted) return keep(`${facts.uncommitted} uncommitted`);
  if (facts.hidden.length) return keep(`files hidden from git status: ${some(facts.hidden)}`);
  if (facts.precious.length) return keep(`ignored files that may not be rebuildable: ${some(facts.precious)}`);
  if (facts.nested.length) return keep(`other worktrees inside it: ${some(facts.nested)}`);
  if (facts.links.length) return keep(`links to other folders: ${some(facts.links)}`);
  if (facts.idleHours < idleHours) return keep(`active in the last ${idleHours} hours`);
  if (facts.inUse === "yes") return keep("a program is using it");
  if (facts.inUse === "check-failed") return keep(`the in-use check could not run: ${facts.inUseError}`);
  const merged = pr.state === "MERGED";
  return {
    outcome: "remove",
    reason: `#${pr.number} is ${merged ? "merged" : "open"}${facts.inUse === "not-checked" ? "; in-use not checked" : ""}`,
    deleteBranch: merged,
  };
}

const exec = (cmd, args, cwd) =>
  execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, timeout: 60_000, env: { ...process.env, GH_PROMPT_DISABLED: "1" } });
const git = (cwd, ...args) => exec("git", args, cwd).trimEnd();
const gh = (args, cwd) => exec("gh", args, cwd);
const why = (error) => String(error.stderr || error.message).trim().split("\n")[0];

const real = (file) => {
  try {
    return fs.realpathSync.native(file);
  } catch {
    return path.resolve(file);
  }
};
const inside = (child, parent) => {
  const rest = path.relative(parent, child);
  return rest === "" || (rest !== ".." && !rest.startsWith(`..${path.sep}`) && !path.isAbsolute(rest));
};

export function parseWorktrees(porcelain) {
  return porcelain
    .split(/\n\n/)
    .filter(Boolean)
    .map((block) => {
      const get = (key) => block.match(new RegExp(`^${key}(?: (.*))?$`, "m"));
      return {
        dir: path.resolve(get("worktree")[1]),
        head: get("HEAD")?.[1],
        branch: get("branch")?.[1]?.replace("refs/heads/", "") ?? null,
        locked: get("locked") ? get("locked")[1] || "no reason given" : null,
        missing: Boolean(get("prunable")),
      };
    });
}

/* Never follows a link. `visit` returns false to stay out of a folder. */
function walk(dir, visit, at = "") {
  for (const entry of fs.readdirSync(path.join(dir, at), { withFileTypes: true })) {
    const file = at ? `${at}/${entry.name}` : entry.name;
    if (visit(file, entry) !== false && entry.isDirectory() && !entry.isSymbolicLink()) walk(dir, visit, file);
  }
}

function localFacts(dir) {
  const entries = git(dir, "--no-optional-locks", "status", "--porcelain", "-z", "--ignored=matching", "--untracked-files=normal").split("\0").filter(Boolean);
  const ignored = [];
  let uncommitted = 0;
  for (let i = 0; i < entries.length; i++) {
    const code = entries[i].slice(0, 2);
    if (code === "!!") ignored.push(entries[i].slice(3).replace(/\/$/, ""));
    else uncommitted++;
    if (/[RC]/.test(code)) i++;
  }

  /* assume-unchanged (lowercase tag) and skip-worktree (S) edits never show in status. */
  const hidden = [];
  const tracked = new Set();
  for (const line of git(dir, "ls-files", "-v", "-z").split("\0").filter(Boolean)) {
    const file = line.slice(2);
    tracked.add(file);
    if (/^[a-zS]/.test(line) && fs.existsSync(path.join(dir, file))) hidden.push(file);
  }

  /* A folder that also holds tracked files, such as a bin/ of scripts, is not build output. */
  const trackedFolders = new Set();
  for (const file of tracked) {
    for (let at = file.lastIndexOf("/"); at > 0; at = file.lastIndexOf("/", at - 1)) trackedFolders.add(file.slice(0, at));
  }
  const rebuildable = (file) => {
    const match = file.match(REBUILDABLE);
    if (!match) return false;
    if (!match[2]) return true;
    return !SECRET.test(path.posix.basename(file)) && !trackedFolders.has(match[1] + match[2]);
  };
  const precious = ignored.filter((file) => !rebuildable(file));
  for (const top of ignored.filter((file) => rebuildable(file) && !/(^|\/)node_modules(\/|$)/.test(file))) {
    const full = path.join(dir, top);
    if (!fs.lstatSync(full).isDirectory()) continue;
    walk(full, (file, entry) => {
      if (entry.name === "node_modules") return false;
      if (entry.name === ".git" || SECRET.test(entry.name)) precious.push(`${top}/${file}`);
    });
  }

  const skip = new Set([".git", ...ignored]);
  const links = [];
  const admin = git(dir, "rev-parse", "--absolute-git-dir");
  let newest = 0;
  const touch = (file) => {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (stat) newest = Math.max(newest, stat.mtimeMs);
  };
  for (const file of ["HEAD", "index", "logs/HEAD"]) touch(path.join(admin, file));
  for (const file of ignored) touch(path.join(dir, file));
  walk(dir, (file, entry) => {
    if (skip.has(file)) return false;
    touch(path.join(dir, file));
    if (entry.isSymbolicLink() && !tracked.has(file)) links.push(file);
  });

  return { uncommitted, hidden, precious, links, ignored, newest };
}

function findPr(ghRun, dir, branch, head) {
  const prs = JSON.parse(ghRun(["pr", "list", "--head", branch, "--state", "all", "--limit", "100", "--json", "number,state,headRefOid,url"], dir));
  const rank = { OPEN: 0, MERGED: 1, CLOSED: 2 };
  prs.sort((a, b) => rank[a.state] - rank[b.state] || b.number - a.number);
  const holds = (pr) =>
    pr.headRefOid === head || JSON.parse(ghRun(["pr", "view", pr.url, "--json", "commits"], dir)).commits.some((commit) => commit.oid === head);
  const holder = prs.find((pr) => pr.state !== "CLOSED" && holds(pr));
  if (holder) return { ...holder, hasHead: true };
  return prs[0] ? { ...prs[0], hasHead: false } : null;
}

export function lsofInUse(dir, run = exec) {
  const out = run("lsof", ["-w", "-d", "cwd", "-Fpn"]).split("\n");
  /* An lsof that can't see this process can't see the others either, and would read as "not in use". */
  if (!out.includes(`p${process.pid}`)) throw new Error("lsof did not list this process");
  const target = real(dir);
  return out.some((line) => line.startsWith("n") && inside(line.slice(1), target));
}

class Stranded extends Error {}

/* Windows refuses to rename a folder that a program is working in or holds a file open in. */
export function renameInUse(dir, rename = fs.renameSync) {
  const probe = `${dir}.in-use-check`;
  if (fs.existsSync(probe)) throw new Error(`${probe} already exists`);
  try {
    rename(dir, probe);
  } catch (error) {
    if (["EPERM", "EACCES", "EBUSY"].includes(error.code)) return true;
    throw error;
  }
  for (let attempt = 1; ; attempt++) {
    try {
      rename(probe, dir);
      return false;
    } catch (error) {
      if (attempt === 10) throw new Stranded(`the in-use check renamed ${dir} to ${probe} and could not rename it back (${why(error)}). Rename it back by hand`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
    }
  }
}

function restoreCommands(primary, tree, pr, deleteBranch) {
  const at = `git -C "${primary}"`;
  const add = `${at} worktree add "${tree.dir}" "${tree.branch}"`;
  if (!deleteBranch) return [add];
  const slug = new URL(pr.url).pathname.split("/").slice(1, 3).join("/");
  const fetches = (line) => line.replaceAll("\\", "/").replace(/\.git \(/, " (").toLowerCase().endsWith(`${slug.toLowerCase()} (fetch)`);
  const remote = git(primary, "remote", "-v").split("\n").find(fetches)?.split("\t")[0];
  const source = remote ?? `${new URL(pr.url).origin}/${slug}.git`;
  return [`${at} fetch ${source} pull/${pr.number}/head`, `${at} branch "${tree.branch}" ${tree.head}`, add];
}

export function cleanRepo(repo, options = {}) {
  const {
    remove = false,
    idleHours = 24,
    only = [],
    cwd = process.cwd(),
    now = Date.now(),
    platform = process.platform,
    ghRun = gh,
    inUse = platform === "win32" ? renameInUse : lsofInUse,
  } = options;
  const [primary, ...trees] = parseWorktrees(git(repo, "worktree", "list", "--porcelain"));
  const running = [real(cwd), real(fileURLToPath(import.meta.url))];
  const wanted = only.map(real);
  const rows = [];
  const errors = [];

  for (const tree of trees) {
    if (wanted.length && !wanted.includes(real(tree.dir))) continue;
    const row = { repo: primary.dir, path: tree.dir, branch: tree.branch, head: tree.head ?? null, pr: null };
    rows.push(row);
    try {
      const facts = { ...tree, current: running.some((file) => inside(file, real(tree.dir))) };
      let local;
      if (!facts.current && !facts.locked && !facts.missing && facts.branch) {
        local = localFacts(tree.dir);
        const pr = findPr(ghRun, tree.dir, tree.branch, tree.head);
        const nested = trees.filter((other) => other !== tree && inside(other.dir, tree.dir)).map((other) => other.dir);
        Object.assign(facts, local, { pr, nested, idleHours: (now - local.newest) / HOUR });
        if (pr) row.pr = { number: pr.number, state: pr.state, url: pr.url };
      }
      let decision = decide(facts, { idleHours });

      if (decision.outcome === "remove") {
        /* A dry run changes nothing, so it skips the check that renames the folder. */
        if (!remove && platform === "win32") facts.inUse = "not-checked";
        else {
          try {
            facts.inUse = inUse(tree.dir) ? "yes" : "no";
          } catch (error) {
            if (error instanceof Stranded) throw error;
            Object.assign(facts, { inUse: "check-failed", inUseError: why(error) });
            errors.push({ path: tree.dir, message: `in-use check failed: ${why(error)}` });
          }
        }
        decision = decide(facts, { idleHours });
      }
      Object.assign(row, { outcome: decision.outcome, reason: decision.reason });
      if (decision.outcome !== "remove") continue;

      Object.assign(row, { deleteBranch: decision.deleteBranch, restore: restoreCommands(primary.dir, tree, facts.pr, decision.deleteBranch) });
      if (!remove) continue;
      const log = path.join(git(primary.dir, "rev-parse", "--path-format=absolute", "--git-common-dir"), "clean-worktrees.log");
      fs.appendFileSync(log, `${new Date(now).toISOString()} removing ${tree.dir} (${tree.branch} ${tree.head}). To restore:\n${row.restore.map((line) => `  ${line}\n`).join("")}`);
      /* On Windows, git follows a linked folder and deletes its target. rmSync removes only the link,
         so the ignored folders, where links such as node_modules live, go this way first.
      */
      for (const file of local.ignored) fs.rmSync(path.join(tree.dir, file), { recursive: true, force: true });
      /* No --force, so git checks for unsaved work once more. */
      git(primary.dir, "worktree", "remove", tree.dir);
      row.outcome = "removed";
      /* The old value makes git refuse if the branch moved since it was checked. */
      if (decision.deleteBranch && !trees.some((other) => other !== tree && other.branch === tree.branch)) {
        git(primary.dir, "update-ref", "-d", `refs/heads/${tree.branch}`, tree.head);
      }
    } catch (error) {
      if (row.outcome !== "removed") Object.assign(row, { outcome: "keep", reason: `check or removal failed: ${why(error)}` });
      errors.push({ path: tree.dir, message: why(error) });
      if (error instanceof Stranded) {
        errors.push({ path: repo, message: "stopped early" });
        return { rows, errors, stopped: true };
      }
    }
  }
  return { rows, errors };
}

function defaultTempRoots(env = process.env) {
  const parents = [env.CLAUDE_CODE_TMPDIR, os.tmpdir(), process.platform === "win32" ? null : "/tmp"].filter(Boolean);
  const roots = [];
  for (const parent of new Set(parents.filter((dir) => fs.existsSync(dir)).map(real))) {
    for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
      if (entry.isDirectory() && /^claude(-\d+)?$/.test(entry.name)) roots.push(path.join(parent, entry.name));
    }
  }
  return roots;
}

/* Deleting a folder that holds a linked worktree, or the repo that registers one, breaks it. */
function isWorktreeMarker(file, entry) {
  if (entry.name !== ".git") return false;
  if (entry.isDirectory()) {
    const registry = path.join(file, "worktrees");
    return fs.existsSync(registry) && fs.readdirSync(registry).length > 0;
  }
  const admin = fs.readFileSync(file, "utf8").match(/^gitdir: (.+)$/m)?.[1].trim();
  if (!admin) return false;
  const full = path.resolve(path.dirname(file), admin);
  return path.basename(path.dirname(full)) === "worktrees" && fs.existsSync(full);
}

export function listTemp(roots, { days = 7, now = Date.now() } = {}) {
  const folders = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => path.join(dir, entry.name));
  const rows = [];
  const errors = [];
  for (const root of roots) {
    let sessions = [];
    try {
      sessions = folders(root).flatMap(folders);
    } catch (error) {
      errors.push({ path: root, message: why(error) });
    }
    for (const session of sessions) {
      let newest = 0;
      let checked = true;
      const worktrees = [];
      try {
        newest = fs.lstatSync(session).mtimeMs;
        walk(session, (file, entry) => {
          /* A recently changed session is never listed, so the rest of it needs no look. */
          if (now - newest < days * 24 * HOUR) return false;
          const full = path.join(session, file);
          newest = Math.max(newest, fs.lstatSync(full).mtimeMs);
          if (isWorktreeMarker(full, entry)) worktrees.push(path.dirname(full));
          return entry.name !== "node_modules" && entry.name !== ".git";
        });
      } catch {
        checked = false;
      }
      const ageDays = Math.floor((now - newest) / (24 * HOUR));
      if (ageDays >= days) rows.push({ path: session, ageDays, worktrees, checked });
    }
  }
  return { rows, errors };
}

export function parseCli(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      delete: { type: "boolean", default: false },
      only: { type: "string", multiple: true, default: [] },
      "idle-hours": { type: "string", default: "24" },
      temp: { type: "string", multiple: true },
      "temp-days": { type: "string", default: "7" },
      json: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  const count = (name) => {
    const n = Number(values[name]);
    if (values[name].trim() === "" || !Number.isFinite(n) || n < 0) throw new Error(`--${name} needs a number of 0 or more`);
    return n;
  };
  return {
    help: values.help,
    json: values.json,
    remove: values.delete,
    only: values.only,
    idleHours: count("idle-hours"),
    tempRoots: values.temp,
    tempDays: count("temp-days"),
    repos: positionals,
  };
}

function print({ mode, worktrees, temp, errors }) {
  const titles = { removed: "Removed", remove: "Would remove (run again with --delete)", flag: "Flagged for you to decide", keep: "Kept" };
  for (const [outcome, title] of Object.entries(titles)) {
    const rows = worktrees.filter((row) => row.outcome === outcome);
    if (!rows.length) continue;
    console.log(`${title}:`);
    for (const row of rows) {
      console.log(`- ${row.path} (${row.branch ?? "detached"}): ${row.reason}`);
      if (row.restore) console.log(row.restore.map((line) => `    ${line}`).join("\n"));
    }
  }
  if (!worktrees.length) console.log("No linked worktrees.");
  if (temp.length) {
    console.log("Old temp folders (listed only):");
    for (const row of temp) {
      const note = row.worktrees.length ? `, holds git worktrees, do not delete: ${row.worktrees.join(", ")}` : row.checked ? "" : ", could not be checked for worktrees";
      console.log(`- ${row.path}: ${row.ageDays} days${note}`);
    }
  }
  if (errors.length) {
    console.log(`Errors (${mode}):`);
    for (const error of errors) console.log(`- ${error.path}: ${error.message}`);
  }
}

function main(argv) {
  let options;
  try {
    options = parseCli(argv);
  } catch (error) {
    console.error(`error: ${error.message}\n\n${USAGE}`);
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  const report = { mode: options.remove ? "delete" : "dry-run", worktrees: [], temp: [], errors: [] };
  for (const repo of options.repos.length ? options.repos : [process.cwd()]) {
    try {
      const result = cleanRepo(repo, options);
      report.worktrees.push(...result.rows);
      report.errors.push(...result.errors);
      if (result.stopped) break;
    } catch (error) {
      report.errors.push({ path: repo, message: why(error) });
    }
  }
  if (!options.only.length) {
    try {
      const temp = listTemp(options.tempRoots ?? defaultTempRoots(), { days: options.tempDays });
      report.temp = temp.rows;
      report.errors.push(...temp.errors);
    } catch (error) {
      report.errors.push({ path: "temp folders", message: why(error) });
    }
  }
  if (options.json) console.log(JSON.stringify(report, null, 2));
  else print(report);
  return report.errors.length ? 1 : 0;
}

if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
