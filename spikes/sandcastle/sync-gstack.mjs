// Copies the built gstack plugin into the Docker build context (.sandcastle/gstack).
import fs from "node:fs";
import path from "node:path";

const src = path.resolve(process.env.GSTACK_DIR ?? "../gstack");
const dest = path.resolve(".sandcastle/gstack");
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(path.join(src, ".claude-plugin/marketplace.json"), path.join(dest, ".claude-plugin/marketplace.json"));
fs.cpSync(path.join(src, "dist/claude-code"), path.join(dest, "dist/claude-code"), { recursive: true });
console.log(`synced ${src} -> ${dest}`);
