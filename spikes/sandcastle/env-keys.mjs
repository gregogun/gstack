// Host hook: lists env var NAMES (never values) inside the running sandbox container.
import { execFileSync } from "node:child_process";
import fs from "node:fs";

const names = execFileSync("docker", ["ps", "--filter", "ancestor=sandcastle:sandcastle-spike", "--format", "{{.Names}}"], { encoding: "utf8" }).trim().split("\n").filter(Boolean);
const lines = names.map((name) => {
  const keys = execFileSync("docker", ["exec", name, "sh", "-c", "env | cut -d= -f1 | sort"], { encoding: "utf8" }).trim().split("\n");
  return `${name}: ${keys.join(" ")}`;
});
fs.mkdirSync(new URL("./logs/", import.meta.url), { recursive: true });
fs.writeFileSync(new URL("./logs/env-keys.txt", import.meta.url), lines.join("\n") + "\n");
