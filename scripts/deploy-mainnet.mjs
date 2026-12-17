// Deploy Otorga on Stellar mainnet from a SEP-55 release.
//
//   node scripts/deploy-mainnet.mjs                     plan only: checks, release hashes, cost
//   node scripts/deploy-mainnet.mjs --yes               install the release wasms + deploy the factory
//
// Options: --release <tag> (default v0.1.0), --identity <stellar-cli identity> (default otorga-main).
// The wasms are downloaded from the GitHub release and checked against its SHA256SUMS before
// anything is sent; the factory is deployed with Lineage::Mainnet over Trustless Work's installed
// mainnet wasm 2ddb5ef1…. Writes deployments/mainnet.json.
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

import { NETWORKS, accountExists, deploy, planCost, wasmFiles } from "./deploy.mjs";

const { values } = parseArgs({
  options: {
    release: { type: "string", default: "v0.1.0" },
    identity: { type: "string", default: "otorga-main" },
    yes: { type: "boolean", default: false },
  },
});

const net = NETWORKS.mainnet;
const address = execFileSync("stellar", ["keys", "address", values.identity], { encoding: "utf8" }).trim();
const files = await wasmFiles(values.release);
console.log(`release ${values.release}`);
for (const f of Object.values(files)) console.log(`  ${f.file}  ${f.hash}  (sha256 matches SHA256SUMS)`);

// Trustless Work's mainnet escrow wasm must already be installed: the factory deploys from it.
const server = await import("@stellar/stellar-sdk").then(({ rpc }) => new rpc.Server(net.rpc));
const { xdr } = await import("@stellar/stellar-sdk");
const tw = await server.getLedgerEntries(xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(net.twWasm, "hex") })));
console.log(`Trustless Work mainnet wasm ${net.twWasm.slice(0, 8)}… installed: ${tw.entries.length === 1 ? "yes" : "NO"}`);

const cost = await planCost("mainnet", files, address);
const uploads = Object.values(cost).reduce((s, c) => s + (c.xlm ?? 0), 0);
console.log("upload cost (simulated, mostly 120 days of code rent):");
for (const c of Object.values(cost)) console.log(`  ${c.file}  ${c.bytes ?? "?"} B  ${c.xlm ?? c.error} XLM`);
console.log(`  total ≈ ${uploads.toFixed(2)} XLM, plus the factory deploy (instance rent) and fees`);

const exists = await accountExists("mainnet", address);
let xlm = 0;
if (exists) {
  const acc = await fetch(`${net.horizon}/accounts/${address}`).then((r) => r.json());
  xlm = Number(acc.balances.find((b) => b.asset_type === "native")?.balance ?? 0);
}
console.log(`deployer ${values.identity} ${address}: ${exists ? `${xlm} XLM` : "not on mainnet yet (unfunded)"}`);

const needed = uploads + 15; // factory deploy + fees + margin
if (!values.yes || !exists || xlm < needed) {
  console.log(
    !exists || xlm < needed
      ? `\nnot deploying: fund ${address} with at least ~${Math.ceil(needed)} XLM, then run with --yes`
      : "\nplan only: run with --yes to deploy",
  );
  process.exit(0);
}
const out = await deploy({ network: "mainnet", release: values.release, identity: values.identity });
console.log(`\nfactory ${out.factory}`);
console.log("next: set networks.mainnet.factory and wasm in packages/sdk/src/networks.ts, then node scripts/mainnet-runs.mjs");
