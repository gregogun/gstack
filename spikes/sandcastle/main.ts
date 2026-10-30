// Spike harness for gstack#65. One check per invocation:
//   npx tsx .sandcastle/main.ts <trivial|skill|report|env|abort|hang|branch>
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { run, claudeCode, Output } from "@ai-hero/sandcastle";
import { docker } from "@ai-hero/sandcastle/sandboxes/docker";
import { z } from "zod";

const GSTACK = process.env.GSTACK_DIR ?? path.resolve("../gstack");
const MODEL = process.env.SPIKE_MODEL ?? "claude-sonnet-5-5";
const check = process.argv[2];

const ReportSchema = z.object({
  title: z.string().min(1),
  status: z.enum(["done", "running", "blocked", "failed"]),
  summary: z.string().default(""),
  completed: z.array(z.string()).default([]),
  blockers: z.array(z.string()).default([]),
  next: z.array(z.string()).default([]),
  links: z.array(z.object({ label: z.string(), url: z.string().url() })).default([]),
});

// Sandcastle runs `claude --print ... -p -`. With --print already set, the trailing `-p -` makes
// Claude Code prepend "-" to the stdin prompt, so a leading /skill command never expands.
const claude = claudeCode(MODEL);
const agent = {
  ...claude,
  buildPrintCommand: (opts: Parameters<typeof claude.buildPrintCommand>[0]) => {
    const cmd = claude.buildPrintCommand(opts);
    return { ...cmd, command: cmd.command.replace(/ -p -$/, "") };
  },
};

const base = {
  agent,
  sandbox: docker(),
  logging: { type: "stdout", verbose: true },
  // Never "head": it bind-mounts the host repo, which exposes .sandcastle/.env to the agent.
  branchStrategy: { type: "merge-to-head" },
} as const;

function show(result: any) {
  const { output, commits, branch, completionSignal, logFilePath } = result;
  console.log(JSON.stringify({ branch, commits, completionSignal, output, logFilePath, keys: Object.keys(result) }, null, 2));
}

function containers() {
  return spawnSync("docker", ["ps", "-a", "--format", "{{.Names}}\t{{.Image}}\t{{.Status}}"], { encoding: "utf8" }).stdout;
}

const SLEEP_PROMPT = "Run the shell command `sleep 600` in the foreground and wait for it to finish.";

switch (check) {
  case "trivial":
    show(await run({ ...base, prompt: "Reply with the single word PONG, then output <promise>COMPLETE</promise>." }));
    break;

  case "skill":
    show(await run({
      ...base,
      prompt: process.env.SPIKE_PROMPT ?? "/gstack:report\n\nDo not send anything. If the gstack:report skill loaded, say SKILL_LOADED and quote its first heading. Otherwise say SKILL_MISSING. Then output <promise>COMPLETE</promise>.",
    }));
    break;

  case "report": {
    const result = await run({
      ...base,
      maxIterations: 1,
      prompt: `List the files in the repo root. Then write a status report as JSON inside <report> tags matching:
{ title: string; status: "done"|"running"|"blocked"|"failed"; summary: string; completed: string[]; blockers: string[]; next: string[]; links: {label: string; url: string}[] }`,
      output: Output.object({ tag: "report", schema: ReportSchema, maxRetries: 1 }),
    });
    console.log(JSON.stringify(result.output, null, 2));
    // Host side: the report port runs here, so Telegram secrets never enter the sandbox.
    const sent = spawnSync(process.execPath, [path.join(GSTACK, "skills/report/scripts/report.mjs")], {
      input: JSON.stringify(result.output),
      encoding: "utf8",
    });
    console.log("report.mjs exit", sent.status, sent.stdout, sent.stderr);
    break;
  }

  case "env": {
    const hook = `node "${path.resolve(".sandcastle/env-keys.mjs").replaceAll("\\", "/")}"`;
    show(await run({
      ...base,
      prompt: "Reply OK, then output <promise>COMPLETE</promise>.",
      hooks: { host: { onSandboxReady: [{ command: hook }] } },
    }));
    console.log(fs.readFileSync(".sandcastle/logs/env-keys.txt", "utf8"));
    break;
  }

  case "abort": {
    const ac = new AbortController();
    setTimeout(() => { console.log(">>> aborting"); ac.abort(new Error("spike abort")); }, Number(process.env.ABORT_AFTER_MS ?? 90_000));
    try {
      await run({ ...base, signal: ac.signal, prompt: SLEEP_PROMPT });
    } catch (e) {
      console.log("run rejected:", (e as Error).message);
    }
    console.log("containers after abort:\n" + containers());
    break;
  }

  case "hang":
    // Kill from outside with `taskkill /PID <pid> /T /F`, then run `docker ps -a`.
    console.log("node pid", process.pid);
    // The agent refuses a bare `sleep`, so hang in a sandbox hook instead: the container is up and node is waiting.
    await run({ ...base, prompt: "Reply OK.", hooks: { sandbox: { onSandboxReady: [{ command: "sleep 600", timeoutMs: 900_000 }] } } });
    break;

  case "branch":
    show(await run({
      ...base,
      branchStrategy: { type: "branch", branch: "gstack/spike-job" },
      prompt: "Create a file named SPIKE.md containing the line 'hello from sandcastle', commit it with message 'spike: add SPIKE.md', then output <promise>COMPLETE</promise>.",
    }));
    break;

  default:
    console.error("usage: npx tsx .sandcastle/main.ts <trivial|skill|report|env|abort|hang|branch>");
    process.exit(2);
}
