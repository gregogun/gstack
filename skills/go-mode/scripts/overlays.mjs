#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { expand, OVERLAY, overlaySources, real } from "./plugins.mjs";

const USAGE = "usage: overlays.mjs --plugin-root <dir> [--plugin-records <file>] [--marketplace-records <file>] [--settings <file>]...";

function usage(message) {
  if (message) console.error(message);
  console.error(USAGE);
  process.exit(2);
}

let args;
try {
  ({ values: args } = parseArgs({
    options: {
      "plugin-root": { type: "string" },
      "plugin-records": { type: "string" },
      "marketplace-records": { type: "string" },
      settings: { type: "string", multiple: true, default: [] },
    },
  }));
} catch (e) {
  usage(e.message);
}
if (!args["plugin-root"]) usage();

try {
  const sources = overlaySources({
    pluginRoot: real(expand(args["plugin-root"])),
    cwd: real(process.cwd()),
    pluginRecords: args["plugin-records"],
    marketplaceRecords: args["marketplace-records"],
    settings: args.settings,
  });
  for (const { origin, dir } of sources) {
    const index = path.join(dir, OVERLAY, "INDEX.md");
    if (fs.existsSync(index)) console.log(`${origin}\t${index}`);
  }
} catch (e) {
  console.error(e.message);
  process.exit(2);
}
