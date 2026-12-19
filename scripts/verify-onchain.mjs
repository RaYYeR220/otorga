// Check every Otorga claim against the chain. Read-only: no keys, public Horizon + RPC + GitHub.
//
//   pnpm verify            (or: node scripts/verify-onchain.mjs)
//
// For each network with a deployments/<network>.json:
//  • the factory runs the release's factory wasm, and installs the release's account and referee
//    wasms (hashes from the GitHub release's SHA256SUMS, SEP-55 builds);
//  • every deal in the recorded runs runs the account wasm of the deployment that created it;
//  • every recorded transaction succeeded (or failed, where the run recorded a refusal on-chain);
//  • every recorded balance change happened: Horizon `account_credited` effects of that
//    transaction, in USDC, to the exact stroop.
import { existsSync, readFileSync } from "node:fs";

import { Account, Address, Operation, StrKey, TransactionBuilder, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";

import { releaseSums } from "./lib/release.mjs";

const root = new URL("../", import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const rows = [];
const row = (network, check, detail, ok) => rows.push({ network, check, detail, ok });
const stroops = (s) => BigInt(Math.round(Number(s) * 1e7));
/** Hex of a 32-byte hash, whichever shape the XDR layer returns it in. */
const hex = (h) => Buffer.from(h?.value ?? h).toString("hex");

async function pool(items, n, f) {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await f(items[k]);
      }
    }),
  );
  return out;
}

async function horizon(base, path) {
  for (let a = 0; a < 4; a++) {
    const r = await fetch(`${base}${path}`);
    if (r.ok) return r.json();
    if (r.status === 404) return null;
    await new Promise((s) => setTimeout(s, 500 * (a + 1)));
  }
  throw new Error(`horizon ${path}`);
}

/** Wasm hash a contract instance runs, straight from its ledger entry. */
async function wasmOf(server, contract) {
  const key = xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contract).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
  const res = await server.getLedgerEntries(key);
  const e = res.entries[0];
  if (!e) return null;
  const inst = e.val.contractData.val.instance;
  return hex(inst.executable.wasmHash ?? inst.executable.wasm);
}

/** Every step with a hash, from every run kind (e2e, sdk, keeper, live, rehearsal). */
function stepsOf(runs) {
  const out = [];
  for (const [kind, list] of Object.entries(runs)) {
    for (const run of list) {
      const factory = run.factory ?? null;
      for (const s of run.steps ?? []) {
        if (s.hash) out.push({ kind, factory, step: s.step, hash: s.hash, ok: s.ok !== false, expect: s.expect });
      }
      for (const l of run.lines ?? []) {
        // a native release is approve + release: the payout is in the last transaction
        const hs = l.hashes ?? [];
        hs.forEach((h, n) =>
          out.push({ kind, factory, step: `${l.action}${l.i !== undefined ? ` ${l.i}` : ""} ${l.account?.slice(0, 8) ?? ""}`, hash: h, ok: l.ok, expect: n === hs.length - 1 ? l.expect : undefined }),
        );
      }
    }
  }
  return out;
}

function dealsOf(runs) {
  const out = [];
  for (const list of Object.values(runs)) {
    for (const run of list) {
      if (run.deal?.account) out.push({ account: run.deal.account, factory: run.factory });
      for (const d of Object.values(run.deals ?? {})) out.push({ account: d.account, factory: run.factory });
    }
  }
  return out;
}

const started = Date.now();
for (const network of ["testnet", "mainnet"]) {
  if (!existsSync(new URL(`deployments/${network}.json`, root))) continue;
  const dep = read(`deployments/${network}.json`);
  const server = new rpc.Server(dep.rpc);
  const hz = dep.horizon ?? (network === "mainnet" ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");

  // 1. contracts = release wasms
  if (dep.release) {
    const sums = await releaseSums(dep.release.tag);
    const rel = (name) => Object.entries(sums).find(([f]) => f.startsWith(`${name}_v`))?.[1];
    const factoryWasm = await wasmOf(server, dep.factory);
    row(network, `factory runs ${dep.release.tag} otorga_factory`, `${dep.factory.slice(0, 8)}… ${factoryWasm?.slice(0, 12)}…`, factoryWasm === rel("otorga_factory"));
    const reader = new Account(StrKey.encodeEd25519PublicKey(Buffer.alloc(32)), "0");
    const t = await server.simulateTransaction(
      new TransactionBuilder(reader, { fee: "100", networkPassphrase: dep.passphrase })
        .addOperation(Operation.invokeContractFunction({ contract: dep.factory, function: "config", args: [] }))
        .setTimeout(30)
        .build(),
    );
    const cfg = scValToNative(t.result.retval);
    row(network, `factory deploys ${dep.release.tag} otorga_account`, Buffer.from(cfg.account_wasm).toString("hex").slice(0, 12) + "…", Buffer.from(cfg.account_wasm).toString("hex") === rel("otorga_account"));
    row(network, `factory deploys ${dep.release.tag} otorga_referee`, Buffer.from(cfg.referee_wasm).toString("hex").slice(0, 12) + "…", Buffer.from(cfg.referee_wasm).toString("hex") === rel("otorga_referee"));
    row(network, "factory deploys Trustless Work's wasm", Buffer.from(cfg.tw_wasm).toString("hex").slice(0, 12) + "…", Buffer.from(cfg.tw_wasm).toString("hex") === dep.wasm.trustlessWorkEscrow);
  }

  // the deployment's own transactions (wasm installs, factory deploy), when recorded
  if (dep.transactions) {
    const deployTx = Object.entries(dep.transactions);
    const ok = await pool(deployTx, 4, async ([, h]) => (await horizon(hz, `/transactions/${h}`))?.successful === true);
    row(network, "deployment transactions succeeded", `${ok.filter(Boolean).length}/${deployTx.length} tx`, ok.every(Boolean));
  }

  const runsFile = `deployments/${network}-runs.json`;
  if (!existsSync(new URL(runsFile, root))) continue;
  const runs = read(runsFile);

  // 2. every deal runs the account wasm of the deployment that created it
  const deployments = [dep, ...(dep.previous ?? [])];
  const deals = dealsOf(runs);
  const dealResults = await pool(deals, 6, async (d) => {
    const expected = (deployments.find((x) => x.factory === d.factory) ?? dep).wasm.account;
    return { d, got: await wasmOf(server, d.account), expected };
  });
  const goodDeals = dealResults.filter((r) => r.got === r.expected).length;
  row(network, "deal accounts run the deployed account wasm", `${goodDeals}/${deals.length} deals`, goodDeals === deals.length);

  // 3. every transaction: status as recorded, balance changes as recorded
  const steps = stepsOf(runs);
  const results = await pool(steps, 8, async (s) => {
    const t = await horizon(hz, `/transactions/${s.hash}`);
    if (!t) return { s, ok: false, why: "not found" };
    if (t.successful !== s.ok) return { s, ok: false, why: `successful=${t.successful}` };
    if (!s.expect) return { s, ok: true };
    const fx = await horizon(hz, `/transactions/${s.hash}/effects?limit=200`);
    const credited = new Map();
    for (const e of fx._embedded.records) {
      if (e.type === "account_credited" && e.asset_code === "USDC") credited.set(e.account, (credited.get(e.account) ?? 0n) + stroops(e.amount));
    }
    for (const x of s.expect) {
      const got = credited.get(x.account) ?? 0n;
      if (got !== BigInt(x.delta)) return { s, ok: false, why: `${x.account.slice(0, 6)} +${got} != +${x.delta}` };
    }
    return { s, ok: true, deltas: s.expect.length };
  });
  for (const kind of [...new Set(steps.map((s) => s.kind))]) {
    const mine = results.filter((r) => r.s.kind === kind);
    const bad = mine.filter((r) => !r.ok);
    const deltas = mine.reduce((n, r) => n + (r.deltas ?? 0), 0);
    row(network, `${kind}: transactions as recorded`, `${mine.length - bad.length}/${mine.length} tx, ${deltas} balance changes`, bad.length === 0);
    for (const b of bad) row(network, `  ${b.s.step}`, `${b.s.hash.slice(0, 8)}… ${b.why}`, false);
  }
}

const w = Math.max(...rows.map((r) => r.check.length));
for (const r of rows) console.log(`${r.ok ? "✓" : "✗"}  ${r.network.padEnd(8)} ${r.check.padEnd(w)}  ${r.detail}`);
const failed = rows.filter((r) => !r.ok).length;
console.log(`\n${failed ? `✗ ${failed} check(s) failed` : `✓ all ${rows.length} checks passed`} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exit(failed ? 1 : 0);
