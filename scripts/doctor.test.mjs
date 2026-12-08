import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DOCTOR = path.join(REPO, "skills/doctor/scripts/doctor.mjs");
const COPIED = ["scripts/build.mjs", "skills/go-mode/scripts/model-table.mjs"];

const skill = (name, extra = "") => `---\nname: ${name}\ndescription: test\n${extra}---\n\n# ${name}\n`;
const past = () => new Date(Date.now() - 60_000);
const future = () => new Date(Date.now() + 60_000);

function write(root, files) {
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), typeof text === "string" ? text : JSON.stringify(text));
  }
}

function touch(file, when) {
  fs.utimesSync(file, when, when);
}

function makeLocalMarketplaceInstall(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "doctor-test-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  write(root, {
    ...Object.fromEntries(COPIED.map((f) => [`repo/${f}`, fs.readFileSync(path.join(REPO, f), "utf8")])),
    "repo/.claude-plugin/marketplace.json": { plugins: [{ name: "gstack", source: "./dist/fx" }] },
    "repo/LICENSE": "MIT\n",
    "repo/agents/.keep": "",
    "repo/skills/teach/SKILL.md": skill("teach"),
    "repo/skills/grilling/SKILL.md": skill("grilling"),
    "repo/skills/why/SKILL.md": skill("why"),
    "repo/skills/go-mode/SKILL.md": `${skill("go-mode")}\n## Principles\n\n**Core**\n\n- **Prove It Works.** After a task.\n- **Sequence Work into Verifiable Units** (**principle-sequence-verifiable-units**). Multi-step work.\n\n## Playbooks\n\n- **Bug fix.** A defect.\n- **Housekeeping.** Cleanup. File: \`playbooks/worktree-cleanup.md\`.\n`,
    "repo/skills/go-mode/references/model-roles.md":
      "## Roles\n\n| Role | Entries | Can drop | Used by | Description |\n|---|---|---|---|---|\n| `bug-fix` | one | yes | x | y |\n",
    "repo/harnesses/fx/harness.json": {
      manifest: { source: "plugin.json", target: ".claude-plugin/plugin.json" },
      copy: ["LICENSE"],
      models: ["opus", "sonnet"],
      efforts: ["low", "high"],
    },
    "repo/harnesses/fx/plugin.json": { name: "gstack" },
    "repo/harnesses/fx/models.md": "Drop order: high, low\n\n| Role | Model | Effort |\n|---|---|---|\n| `bug-fix` | opus | high |\n",
    "repo/harnesses/fx/README.md": "# fx\n",
    "plugins/installed.json": { plugins: { "gstack@gstack": [{ scope: "user", installPath: path.join(root, "cache/gstack") }] } },
    "plugins/marketplaces.json": { gstack: { source: { source: "directory" }, installLocation: path.join(root, "repo") } },
    "project/README.md": "",
  });
  for (const file of fs.readdirSync(path.join(root, "repo"), { recursive: true })) touch(path.join(root, "repo", file), past());
  const built = spawnSync(process.execPath, [path.join(root, "repo/scripts/build.mjs"), "fx"], { encoding: "utf8" });
  assert.equal(built.status, 0, built.stderr);
  return root;
}

function doctor(root, extra = []) {
  const r = spawnSync(
    process.execPath,
    [
      DOCTOR,
      "--plugin-root", path.join(root, "repo/dist/fx"),
      "--user-skills", path.join(root, "home/skills"),
      "--project-skills", ".claude/skills",
      "--plugin-records", path.join(root, "plugins/installed.json"),
      "--marketplace-records", path.join(root, "plugins/marketplaces.json"),
      "--settings", path.join(root, "settings.json"),
      "--models-config", path.join(root, "home/gstack-models.md"),
      ...extra,
    ],
    { cwd: path.join(root, "project"), encoding: "utf8" },
  );
  const rows = r.stdout
    .split("\n")
    .filter((l) => l.startsWith("| ") && !l.startsWith("| Check"))
    .map((l) => {
      const [check, severity, detail, fix] = l.slice(2, -2).split(" | ");
      return { check, severity, detail, fix };
    });
  return { status: r.status, rows, of: (check) => rows.filter((row) => row.check === check), stderr: r.stderr };
}

function addPlugin(root, id, record, files) {
  const records = JSON.parse(fs.readFileSync(path.join(root, "plugins/installed.json"), "utf8"));
  records.plugins[id] = [record];
  write(root, { "plugins/installed.json": records, ...files });
}

test("a healthy install reports every check ok", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  const r = doctor(root);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(
    r.rows.map((row) => [row.check, row.severity]),
    [["clash", "ok"], ["project copy", "ok"], ["lookalike", "ok"], ["install scope", "ok"], ["stale build", "ok"], ["model config", "ok"], ["overlays", "n/a"]],
  );
});

test("a user skill with a gstack name is an error, and a bare command runs it", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, { "home/skills/teach/SKILL.md": skill("teach") });
  const r = doctor(root);
  assert.equal(r.status, 1);
  const [clash] = r.of("clash");
  assert.equal(clash.severity, "error");
  assert.match(clash.detail, /user skill at .*home\/skills\/teach takes the bare `\/teach`/);
  assert.match(clash.fix, /Remove or rename/);
});

test("a symlinked clash names the target and offers to remove only the link", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, { "elsewhere/grilling/SKILL.md": skill("grilling") });
  fs.mkdirSync(path.join(root, "home/skills"), { recursive: true });
  fs.symlinkSync(path.join(root, "elsewhere/grilling"), path.join(root, "home/skills/grilling"));
  const [clash] = doctor(root).of("clash");
  assert.equal(clash.severity, "error");
  assert.match(clash.detail, /a symlink to .*elsewhere\/grilling/);
  assert.match(clash.fix, /Remove only the link .*home\/skills\/grilling\. Its target stays\./);
});

test("a user skill whose frontmatter name clashes is caught under another folder name", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, { "home/skills/my-teacher/SKILL.md": skill("teach") });
  assert.equal(doctor(root).of("clash")[0].severity, "error");
});

test("a project copy is a warning with no removal offered", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, { "project/.claude/skills/teach/SKILL.md": skill("teach") });
  const r = doctor(root);
  assert.equal(r.status, 0);
  const [copy] = r.of("project copy");
  assert.equal(copy.severity, "warn");
  assert.match(copy.detail, /takes the bare `\/teach`/);
  assert.doesNotMatch(copy.fix, /[Rr]emove/);
  assert.equal(r.of("clash")[0].severity, "ok");
});

test("a project copy says a user skill with the same name wins the bare command", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, { "project/.claude/skills/teach/SKILL.md": skill("teach"), "home/skills/teach/SKILL.md": skill("teach") });
  const [copy] = doctor(root).of("project copy");
  assert.match(copy.detail, /but the user skill at .*home\/skills\/teach takes the bare name first/);
});

test("a project skills folder that is the user skills folder is not reported twice", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, { "home/skills/teach/SKILL.md": skill("teach") });
  const r = doctor(root, ["--project-skills", path.join(root, "home/skills")]);
  assert.equal(r.of("clash").length, 1);
  assert.equal(r.of("project copy")[0].severity, "ok");
});

test("another enabled plugin gets one error row listing every name it shares", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  addPlugin(root, "other@mkt", { scope: "user", installPath: path.join(root, "cache/other") }, {
    "cache/other/skills/teach/SKILL.md": skill("teach"),
    "cache/other/skills/grilling/SKILL.md": skill("grilling"),
    "cache/other/skills/deploy/SKILL.md": skill("deploy"),
  });
  addPlugin(root, "off@mkt", { scope: "user", installPath: path.join(root, "cache/off") }, {
    "settings.json": { enabledPlugins: { "off@mkt": false } },
    "cache/off/skills/teach/SKILL.md": skill("teach"),
  });
  addPlugin(root, "elsewhere@mkt", { scope: "project", projectPath: path.join(root, "repo"), installPath: path.join(root, "cache/elsewhere") }, {
    "cache/elsewhere/skills/teach/SKILL.md": skill("teach"),
  });
  const r = doctor(root);
  const clashes = r.of("clash");
  assert.equal(clashes.length, 1);
  assert.match(clashes[0].detail, /Plugin other@mkt .* has 2 of gstack's skill names: `grilling`, `teach`\. .*unknown/);
  assert.match(clashes[0].fix, /Disable other@mkt/);
  assert.equal(r.status, 1);
});

test("a second gstack install from another marketplace is a clash, not gstack itself", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  addPlugin(root, "gstack@upstream", { scope: "user", installPath: path.join(root, "cache/gstack-upstream") }, {
    "cache/gstack-upstream/.claude-plugin/plugin.json": { name: "gstack" },
    "cache/gstack-upstream/skills/teach/SKILL.md": skill("teach"),
  });
  const r = doctor(root);
  assert.match(r.of("clash")[0].detail, /Plugin gstack@upstream .*`teach`/);
  assert.equal(r.of("install scope")[0].severity, "ok");
});

test("a model-invocable skill with a close name is a lookalike, and a disabled or short one is not", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "home/skills/grill-me/SKILL.md": skill("grill-me"),
    "home/skills/teachx/SKILL.md": skill("teachx", 'disable-model-invocation: "true" # only when called\n'),
    "home/skills/who/SKILL.md": skill("who"),
    "home/skills/deploy/SKILL.md": skill("deploy"),
  });
  const r = doctor(root);
  const looks = r.of("lookalike");
  assert.equal(looks.length, 1);
  assert.equal(looks[0].severity, "warn");
  assert.match(looks[0].detail, /`grill-me`.*close to gstack's `grilling`/);
  assert.match(looks[0].fix, /add `disable-model-invocation: true`/);
  assert.equal(r.status, 0);
});

test("a bad model config row is an error with its line", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "home/gstack-models.md": "# overrides\n\n| Role | Model | Effort |\n|---|---|---|\n| `bug-fix` | gpt | high |\n| `nope` | opus | low |\n",
  });
  const r = doctor(root);
  assert.equal(r.status, 1);
  const details = r.of("model config").map((row) => `${row.severity} ${row.detail}`);
  assert.equal(details.length, 2);
  assert.match(details[0], /^error .*gstack-models\.md:5: model "gpt" is not one of opus, sonnet, inherit-parent/);
  assert.match(details[1], /^error .*gstack-models\.md:6: unknown role "nope"/);
});

test("a skill source newer than the build is a stale build warning with the rebuild command", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  touch(path.join(root, "repo/skills/teach/SKILL.md"), future());
  const [stale] = doctor(root).of("stale build");
  assert.equal(stale.severity, "warn");
  assert.match(stale.detail, /before .*repo\/skills\/teach\/SKILL\.md changed/);
  assert.match(stale.fix, /^Run `node scripts\/build\.mjs fx` in .*repo\.$/);
});

test("a stale build counts the files the build copies, and not the harness README it never reads", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  touch(path.join(root, "repo/harnesses/fx/README.md"), future());
  assert.equal(doctor(root).of("stale build")[0].severity, "ok");
  touch(path.join(root, "repo/LICENSE"), future());
  assert.match(doctor(root).of("stale build")[0].detail, /before .*repo\/LICENSE changed/);
});

test("a build with no inputs record is a stale build warning", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  fs.rmSync(path.join(root, "repo/dist/fx/build-inputs.json"));
  const [stale] = doctor(root).of("stale build");
  assert.equal(stale.severity, "warn");
  assert.match(stale.fix, /`node scripts\/build\.mjs fx`/);
});

test("a plugin not built from a local folder skips the stale build check, and a project install warns", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "plugins/marketplaces.json": { gstack: { source: { source: "github" }, installLocation: path.join(root, "mkt") } },
    "plugins/installed.json": { plugins: { "gstack@gstack": [{ scope: "project", projectPath: path.join(root, "project"), installPath: path.join(root, "repo/dist/fx") }] } },
  });
  const r = doctor(root);
  assert.equal(r.of("stale build")[0].severity, "n/a");
  const [scope] = r.of("install scope");
  assert.equal(scope.severity, "warn");
  assert.match(scope.detail, /project scope for .*project/);
});

test("a malformed settings file stops only the checks that read it, and exits 2", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, { "settings.json": "{bad" });
  const r = doctor(root);
  assert.equal(r.status, 2);
  assert.match(r.of("clash")[0].detail, /^The check stopped: .*settings\.json is not valid JSON/);
  assert.equal(r.of("model config")[0].severity, "ok");
  assert.equal(r.rows.length, 7);
});

test("an unknown option prints the usage and exits 2", () => {
  const r = spawnSync(process.execPath, [DOCTOR, "--plugin-root", REPO, "--bogus"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Unknown option '--bogus'/);
  assert.match(r.stderr, /^usage: doctor\.mjs --plugin-root/m);
});

test("no skill sends users to the bare /doctor, which is the harness's own command", () => {
  const skills = path.join(REPO, "skills");
  const bare = [];
  for (const file of fs.readdirSync(skills, { recursive: true })) {
    if (!file.endsWith(".md")) continue;
    fs.readFileSync(path.join(skills, file), "utf8").split("\n").forEach((line, i) => {
      if (/(?<![\w:./-])\/doctor\b/.test(line)) bare.push(`skills/${file}:${i + 1}`);
    });
  }
  assert.deepEqual(bare, []);
});

test("a project overlay whose entries all resolve is ok", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "project/.gstack/INDEX.md":
      "# Overlay\n\n## Principles\n\n- **Regenerate Map Files.** Editing a map. Tightens **Prove It Works**.\n\n## Playbooks\n\n- **New Interior.** Building an interior. File: `playbooks/interior.md`.\n\n## Triggers\n\n- Changing an interior → drive it in the editor and screenshot it.\n",
    "project/.gstack/principles/regenerate-map-files.md": "# Regenerate Map Files\n",
    "project/.gstack/playbooks/interior.md": "### New Interior\n\n1. Build it.\n2. Run **Opening a PR**.\n",
  });
  const r = doctor(root);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.of("overlays").map((row) => row.severity), ["ok"]);
});

test("a playbook that declares In-game check passes when its last step runs it", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "project/.gstack/INDEX.md": "## Playbooks\n\n- **New Prop.** Streaming a prop. Closes with **In-game check**.\n",
    "project/.gstack/playbooks/new-prop.md": "### New Prop\n\n1. Export the prop.\n2. Run **In-game check**.\n",
  });
  const r = doctor(root);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.of("overlays").map((row) => row.severity), ["ok"]);
});

test("a playbook with no Closes with defaults to Opening a PR", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "project/.gstack/INDEX.md": "## Playbooks\n\n- **New Script.** Writing a script.\n",
    "project/.gstack/playbooks/new-script.md": "### New Script\n\n1. Write it.\n2. Run **Opening a PR**.\n",
  });
  assert.deepEqual(doctor(root).of("overlays").map((row) => row.severity), ["ok"]);
  write(root, { "project/.gstack/playbooks/new-script.md": "### New Script\n\n1. Write it.\n2. Run **Handoff**.\n" });
  const [row] = doctor(root).of("overlays");
  assert.equal(row.severity, "warn");
  assert.match(row.detail, /does not name \*\*Opening a PR\*\*/);
});

test("a closing step outside the set is an error that names the allowed steps", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "project/.gstack/INDEX.md": "## Playbooks\n\n- **New Prop.** Streaming a prop. Closes with **Ship It**.\n",
    "project/.gstack/playbooks/new-prop.md": "### New Prop\n\n1. Run **Ship It**.\n",
  });
  const r = doctor(root);
  assert.equal(r.status, 1);
  const [row] = r.of("overlays");
  assert.equal(row.severity, "error");
  assert.match(row.detail, /closes with \*\*Ship It\*\*, which is not a closing step/);
  assert.match(row.fix, /Opening a PR\*\*, \*\*In-game check\*\*, \*\*Handoff\*\*/);
});

test("a playbook whose last step doesn't name its closing step is a warning", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "project/.gstack/INDEX.md": "## Playbooks\n\n- **New Prop.** Streaming a prop. Closes with **Handoff**.\n",
    "project/.gstack/playbooks/new-prop.md": "### New Prop\n\n1. Run **Handoff**.\n2. Tell the user it is done.\n",
  });
  const r = doctor(root);
  assert.equal(r.status, 0);
  const [row] = r.of("overlays");
  assert.equal(row.severity, "warn");
  assert.match(row.detail, /last numbered step of \.gstack\/playbooks\/new-prop\.md does not name \*\*Handoff\*\*/);
});

test("an overlay entry with no file is an error, and a file with no entry is a warning", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "project/.gstack/INDEX.md": "## Principles\n\n- **Missing One.** Sometimes.\n",
    "project/.gstack/playbooks/orphan.md": "### Orphan\n",
  });
  const r = doctor(root);
  assert.equal(r.status, 1);
  const rows = r.of("overlays");
  assert.ok(rows.some((row) => row.severity === "error" && /points at \.gstack\/principles\/missing-one\.md, which does not exist/.test(row.detail)));
  assert.ok(rows.some((row) => row.severity === "warn" && /playbooks\/orphan\.md has no entry in INDEX\.md/.test(row.detail)));
});

test("an overlay can't take a bundled name, even one that sets its own file", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "project/.gstack/INDEX.md": "## Principles\n\n- **Prove it works.** Always.\n\n## Playbooks\n\n- **Housekeeping.** Cleanup.\n",
    "project/.gstack/principles/prove-it-works.md": "# Prove\n",
    "project/.gstack/playbooks/housekeeping.md": "### Housekeeping\n\n1. Run **Opening a PR**.\n",
  });
  const errors = doctor(root).of("overlays").filter((row) => row.severity === "error");
  assert.equal(errors.length, 2);
  assert.match(errors[0].detail, /has the name of gstack's \*\*Prove It Works\*\*/);
  assert.match(errors[1].detail, /has the name of gstack's \*\*Housekeeping\*\*/);
});

test("tightening a principle gstack doesn't have is an error", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, { "project/.gstack/INDEX.md": "## Triggers\n\n- Shipping a map → screenshot it in game. Tightens **Prove Everything**.\n" });
  const [row] = doctor(root).of("overlays");
  assert.equal(row.severity, "error");
  assert.match(row.detail, /Tightens \*\*Prove Everything\*\*`, but gstack has no principle by that name/);
});

test("an overlay with no index, an unknown section, or a trigger with no arrow is a warning", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, { "project/.gstack/principles/a.md": "# A\n" });
  assert.match(doctor(root).of("overlays")[0].detail, /has no INDEX\.md/);
  write(root, { "project/.gstack/INDEX.md": "## Gotchas\n\n- Something.\n\n## Triggers\n\n- Always screenshot.\n\n## Principles\n\n- **A.** Sometimes.\n" });
  const r = doctor(root);
  assert.equal(r.status, 0);
  const details = r.of("overlays").map((row) => `${row.severity} ${row.detail}`);
  assert.ok(details.some((d) => /^warn .*`## Gotchas` section/.test(d)));
  assert.ok(details.some((d) => /^warn .*has a line with no `→`/.test(d)));
});

test("an overlay name can't take a bundled name from the other section, or repeat", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "project/.gstack/INDEX.md": "## Principles\n\n- **Housekeeping.** Tidy.\n- **Twice.** Once.\n\n## Playbooks\n\n- **Prove It Works.** Run it.\n- **Twice.** Again. File: `principles/twice.md`.\n",
    "project/.gstack/principles/housekeeping.md": "# H\n",
    "project/.gstack/principles/twice.md": "# T\n",
    "project/.gstack/playbooks/prove-it-works.md": "### P\n\n1. Run **Opening a PR**.\n",
  });
  const errors = doctor(root).of("overlays").filter((row) => row.severity === "error").map((row) => row.detail);
  assert.ok(errors.some((d) => /project principle \*\*Housekeeping\*\* has the name of gstack's \*\*Housekeeping\*\*/.test(d)));
  assert.ok(errors.some((d) => /project playbook \*\*Prove It Works\*\* has the name of gstack's/.test(d)));
  assert.ok(errors.some((d) => /names \*\*Twice\*\* twice/.test(d)));
});

test("an overlay File outside .gstack is an error", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "project/README.md": "# Readme\n",
    "project/.gstack/INDEX.md": "## Playbooks\n\n- **Escape.** Always. File: `../README.md`.\n",
  });
  const [row] = doctor(root).of("overlays");
  assert.equal(row.severity, "error");
  assert.match(row.detail, /outside \.gstack\//);
});

test("the overlay parser skips fenced examples and reads wrapped entry lines", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "project/.gstack/INDEX.md":
      "## Principles\n\n```markdown\n## Playbooks\n\n- **Housekeeping.** An example.\n```\n\n- **Wrapped.** A long line that\n  carries on. File: `principles/w.md`.\n  tightens **Prove It Works**.\n",
    "project/.gstack/principles/w.md": "# W\n",
  });
  assert.deepEqual(doctor(root).of("overlays").map((row) => row.severity), ["ok"]);
});

test("the overlay parser reads names from gstack's real go-mode index", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, {
    "repo/dist/fx/skills/go-mode/SKILL.md": fs.readFileSync(path.join(REPO, "skills/go-mode/SKILL.md"), "utf8"),
    "project/.gstack/INDEX.md": "## Principles\n\n- **Laziness Protocol.** Mine.\n- **Local.** Tightens **Guard the Context Window**.\n\n## Playbooks\n\n- **Authoring or modifying a skill.** Mine.\n",
    "project/.gstack/principles/laziness-protocol.md": "# L\n",
    "project/.gstack/principles/local.md": "# L\n",
    "project/.gstack/playbooks/authoring-or-modifying-a-skill.md": "### A\n\n1. Run **Opening a PR**.\n",
  });
  const rows = doctor(root).of("overlays");
  assert.deepEqual(rows.map((row) => row.severity), ["error", "error"]);
  assert.match(rows[0].detail, /gstack's \*\*Laziness Protocol\*\*/);
  assert.match(rows[1].detail, /gstack's \*\*Authoring or modifying a skill\*\*/);
});

const OVERLAYS = path.join(REPO, "skills/go-mode/scripts/overlays.mjs");

function overlays(root) {
  const r = spawnSync(
    process.execPath,
    [
      OVERLAYS,
      "--plugin-root", path.join(root, "repo/dist/fx"),
      "--plugin-records", path.join(root, "plugins/installed.json"),
      "--marketplace-records", path.join(root, "plugins/marketplaces.json"),
      "--settings", path.join(root, "settings.json"),
    ],
    { cwd: path.join(root, "project"), encoding: "utf8" },
  );
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.split("\n").filter(Boolean).map((line) => line.split("\t"));
}

function addOverlayPlugin(root, index) {
  addPlugin(root, "gamedev@home", { scope: "user", installPath: path.join(root, "cache/gamedev") }, { "cache/gamedev/.gstack/INDEX.md": index });
}

const principle = (name) => `## Principles\n\n- **${name}.** When it applies.\n`;

test("an enabled plugin's overlay is listed before the repo's", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  addOverlayPlugin(root, principle("Map Files"));
  write(root, { "project/.gstack/INDEX.md": principle("Repo Rule"), "project/.gstack/principles/repo-rule.md": "x\n" });
  assert.deepEqual(overlays(root), [
    ["gamedev@home", path.join(root, "cache/gamedev/.gstack/INDEX.md")],
    ["repo", path.join(root, "project/.gstack/INDEX.md")],
  ]);
});

test("a disabled plugin's overlay is not listed", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  addOverlayPlugin(root, principle("Map Files"));
  write(root, { "settings.json": { enabledPlugins: { "gamedev@home": false } } });
  assert.deepEqual(overlays(root), []);
  assert.equal(doctor(root).of("overlays")[0].severity, "n/a");
});

test("gstack's own plugin root is not an overlay source", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  write(root, { "repo/dist/fx/.gstack/INDEX.md": principle("Own") });
  assert.deepEqual(overlays(root), []);
});

test("a plugin that loads from the repo root is one overlay, not two", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  addPlugin(root, "gamedev@home", { scope: "user", installPath: path.join(root, "project") }, {
    "project/.gstack/INDEX.md": principle("Map Files"),
    "project/.gstack/principles/map-files.md": "x\n",
  });
  assert.deepEqual(overlays(root), [["gamedev@home", path.join(root, "project/.gstack/INDEX.md")]]);
  assert.deepEqual(doctor(root).of("overlays").map((row) => row.severity), ["ok"]);
});

test("doctor names the plugin and path of a plugin overlay with a missing file", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  addOverlayPlugin(root, principle("Map Files"));
  const r = doctor(root);
  assert.equal(r.status, 1);
  const [row] = r.of("overlays");
  assert.equal(row.severity, "error");
  assert.match(row.detail, /^gamedev@home overlay at .*cache\/gamedev\/\.gstack\/INDEX\.md: The principle \*\*Map Files\*\* points at \.gstack\/principles\/map-files\.md, which does not exist/);
});

test("doctor reports a plugin overlay folder with no index", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  addPlugin(root, "gamedev@home", { scope: "user", installPath: path.join(root, "cache/gamedev") }, { "cache/gamedev/.gstack/principles/x.md": "x\n" });
  const [row] = doctor(root).of("overlays");
  assert.equal(row.severity, "warn");
  assert.match(row.detail, /^gamedev@home overlay at .*cache\/gamedev\/\.gstack\/INDEX\.md: \.gstack\/ has no INDEX\.md/);
});

test("a name defined in a plugin overlay and the repo overlay is an error", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  addOverlayPlugin(root, principle("Map Files"));
  write(root, {
    "cache/gamedev/.gstack/principles/map-files.md": "x\n",
    "project/.gstack/INDEX.md": principle("Map Files"),
    "project/.gstack/principles/map-files.md": "x\n",
  });
  const r = doctor(root);
  assert.equal(r.status, 1);
  const rows = r.of("overlays");
  assert.deepEqual(rows.map((row) => row.severity), ["ok", "error"]);
  assert.match(rows[1].detail, /^project overlay at .*project\/\.gstack\/INDEX\.md: \*\*Map Files\*\* is also defined by the gamedev@home overlay/);
});

test("overlays from a plugin and the repo that do not clash are ok", (t) => {
  const root = makeLocalMarketplaceInstall(t);
  addOverlayPlugin(root, principle("Map Files"));
  write(root, {
    "cache/gamedev/.gstack/principles/map-files.md": "x\n",
    "project/.gstack/INDEX.md": principle("Repo Rule"),
    "project/.gstack/principles/repo-rule.md": "x\n",
  });
  const r = doctor(root);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.of("overlays").map((row) => row.severity), ["ok", "ok"]);
});
