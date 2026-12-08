import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const expand = (p) => (p?.startsWith("~/") ? path.join(os.homedir(), p.slice(2)) : p);
export const show = (p) => (p.startsWith(os.homedir() + path.sep) ? `~${p.slice(os.homedir().length)}` : p);
export const real = (p) => (fs.existsSync(p) ? fs.realpathSync(p) : path.resolve(p));

export function readJson(p) {
  if (!p || !fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (e) {
    throw new Error(`${show(p)} is not valid JSON (${e.message})`);
  }
}

/*
 * Splits the install records into the loads of the plugin at `pluginRoot` (own) and the
 * enabled loads of every other plugin that applies to `cwd` (others), sorted by plugin id.
 */
export function resolvePlugins({ pluginRoot, cwd, pluginRecords, marketplaceRecords, settings = [] }) {
  const file = expand(pluginRecords);
  const records = readJson(file)?.plugins ?? {};
  if (Object.values(records).some((list) => !Array.isArray(list))) throw new Error(`${show(file)} lists a plugin's installs as something other than an array`);
  const marketplaces = readJson(expand(marketplaceRecords)) ?? {};
  const enabled = Object.assign({}, ...settings.map((f) => readJson(expand(f))?.enabledPlugins ?? {}));

  // A plugin from a local directory marketplace loads in place from the marketplace folder, not from its install path.
  function loadDir(id, record) {
    const market = marketplaces[id.split("@")[1]];
    if (market?.source?.source === "directory") {
      const entry = readJson(path.join(market.installLocation, ".claude-plugin/marketplace.json"))?.plugins?.find((p) => p.name === id.split("@")[0]);
      if (typeof entry?.source === "string") return { dir: path.resolve(market.installLocation, entry.source), repo: market.installLocation };
    }
    return { dir: record.installPath, repo: null };
  }

  const own = [];
  const others = [];
  for (const [id, list] of Object.entries(records).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const loads = list.map((record) => ({ id, ...record, ...loadDir(id, record) }));
    own.push(...loads.filter((l) => real(l.dir) === pluginRoot));
    const other = loads.find((l) => real(l.dir) !== pluginRoot && (l.scope === "user" || l.scope === "managed" || (l.projectPath && real(l.projectPath) === cwd)));
    if (other && (enabled[id] ?? readJson(path.join(other.dir, ".claude-plugin/plugin.json"))?.defaultEnabled ?? true)) others.push(other);
  }
  return { own, others };
}
