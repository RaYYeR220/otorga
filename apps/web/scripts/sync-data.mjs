// Collect what the site shows from the repo at build time: deployments, recorded runs, the census
// totals and the test counts. Writes .site/data.json (not committed).
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const web = path.resolve(import.meta.dirname, "..");
const root = path.resolve(web, "../..");
const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null);

const networks = {};
for (const net of ["testnet", "mainnet"]) {
  const deployment = readJson(path.join(root, "deployments", `${net}.json`));
  if (!deployment) continue;
  networks[net] = { deployment, runs: readJson(path.join(root, "deployments", `${net}-runs.json`)) ?? {} };
}

function walk(dir, ext, out = []) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "target" || name === "dist") continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

const count = (files, re) => files.reduce((n, f) => n + (readFileSync(f, "utf8").match(re) ?? []).length, 0);
const tests = { contracts: {}, packages: {} };
for (const crate of existsSync(path.join(root, "contracts")) ? readdirSync(path.join(root, "contracts")) : []) {
  const n = count(walk(path.join(root, "contracts", crate), ".rs"), /#\[test\]/g);
  if (n) tests.contracts[crate] = n;
}
for (const pkg of existsSync(path.join(root, "packages")) ? readdirSync(path.join(root, "packages")) : []) {
  const n = count(walk(path.join(root, "packages", pkg, "test"), ".ts"), /^\s*(?:it|test)(?:\.each\([^)]*\))?\(/gm);
  if (n) tests.packages[pkg] = n;
}

const census = readJson(path.join(root, "results", "census.json"));
const numbers = readJson(path.join(root, "results", "numbers.json"));
const rootPkg = readJson(path.join(root, "package.json"));

const data = {
  builtAt: new Date().toISOString(),
  networks,
  census: census?.totals
    ? {
        totals: census.totals,
        stalled: (census.escrows ?? [])
          .filter((e) => e?.classification === "stalled")
          .map((e) => ({
            contract: e.contract_id,
            version: e.version,
            days: e.days_since_last_activity,
            held: e.balance,
            amount: e.amount_total,
            testLike: Boolean(e.test_like),
          }))
          .sort((a, b) => (b.days ?? 0) - (a.days ?? 0)),
      }
    : null,
  numbers,
  tests,
  verify: Boolean(rootPkg?.scripts?.verify),
};

mkdirSync(path.join(web, ".site"), { recursive: true });
writeFileSync(path.join(web, ".site", "data.json"), JSON.stringify(data, null, 2) + "\n");
console.log(`sync-data: ${Object.keys(networks).join(", ") || "no networks"}; census ${census ? "yes" : "no"}`);
