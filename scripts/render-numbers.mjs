// Render results/numbers.json: every number the README cites, computed from files in this repo.
//   pnpm numbers
// Sources: results/census.json (mainnet census), deployments/*-runs.json (live runs), the test
// sources (counted statically: `#[test]` in contracts, `it(` in packages).
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const json = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const usdc = (s) => Number(s);

function files(dir, ext) {
  const out = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) {
      if (!["node_modules", "target", "dist", "test_snapshots"].includes(f)) out.push(...files(p, ext));
    } else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}
const count = (dir, ext, re) => files(join(root, dir), ext).reduce((n, f) => n + (readFileSync(f, "utf8").match(re) ?? []).length, 0);

// ---- census
const censusFile = json("results/census.json");
const c = censusFile.totals;
const stalledRows = censusFile.escrows.filter((e) => e.classification === "stalled" && !e.test_like);
const s = c.stalled_excluding_test_like;
const census = {
  snapshot: { ledger: c.snapshot.rpc_latest_ledger, at: c.snapshot.snapshot_at },
  escrows: c.all_escrows,
  fundedEver: c.funded_ever,
  neverFunded: c.never_funded,
  moved: c.moved,
  stalled: { count: c.stalled.count, usdc: usdc(c.stalled.usdc_held) },
  stalledNonTest: {
    count: s.count,
    usdc: usdc(s.usdc_held),
    daysSinceLastActivity: s.days_since_last_activity,
    waitingOver90Days: s.waiting_over_90_days,
    deliveredButUnpaid: s.delivered_but_unpaid_any_approval_state,
    approvedButUnreleased: s.approved_but_unreleased,
    untouchedSinceInit: s.untouched_since_init,
    openDisputes: s.disputed_open,
    balanceEntryArchived: s.balance_entry_archived,
    sameApproverAndProvider: s.self_dealing_roles,
    // donation pots of the Kindfi platform (title "Kindfi - …"): possibly still fundraising
    kindfiDonationPots: stalledRows.filter((e) => /^kindfi\b/i.test(e.title ?? "")).length,
  },
  bigQueryBytesBilled: 442_190_790_656,
};

// ---- live runs
function runs(network) {
  const p = `deployments/${network}-runs.json`;
  if (!existsSync(join(root, p))) return null;
  const all = json(p);
  const hashes = new Set();
  const steps = [];
  for (const list of Object.values(all)) {
    for (const run of list) {
      for (const st of run.steps ?? []) {
        steps.push(st.step);
        if (st.hash) hashes.add(st.hash);
      }
      for (const l of run.lines ?? []) {
        steps.push(`${l.action}`);
        for (const h of l.hashes ?? []) hashes.add(h);
      }
    }
  }
  const has = (re) => steps.filter((x) => re.test(x)).length;
  return {
    runs: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.length])),
    transactions: hashes.size,
    nativeReleases: has(/release_milestone_funds.*Proof::Rule/) + steps.filter((x) => x === "release").length,
    deadlineRefunds: has(/expire.*(referee|refund)/i),
    localSettlements: has(/fire\(\d\).*(local|Reflector)/i),
    refusalsRecorded: has(/refused|inside the review window/),
    sweeps: steps.filter((x) => x === "sweep").length,
  };
}

const tests = {
  counted: "test cases in source: #[test] in contracts, it() in packages (live tests included)",
  contracts: {
    account: count("contracts/otorga-account/src", ".rs", /#\[test\]/g),
    referee: count("contracts/otorga-referee/src", ".rs", /#\[test\]/g),
    factory: count("contracts/otorga-factory/src", ".rs", /#\[test\]/g),
  },
  packages: {
    sdk: count("packages/sdk/test", ".ts", /\bit\(/g),
    keeper: count("packages/keeper/test", ".ts", /\bit\(/g),
    mcp: count("packages/mcp/test", ".ts", /\bit\(/g),
  },
};
tests.total = Object.values(tests.contracts).reduce((a, b) => a + b, 0) + Object.values(tests.packages).reduce((a, b) => a + b, 0);

const out = {
  generatedAt: new Date().toISOString(),
  census,
  live: { testnet: runs("testnet"), mainnet: runs("mainnet") },
  tests,
};
writeFileSync(join(root, "results/numbers.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
