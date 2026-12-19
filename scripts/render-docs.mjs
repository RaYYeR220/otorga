// Fill every `<!-- n:key -->…<!-- /n -->` marker in the docs from the repository's data, so no
// number in the docs is typed by hand.
//
//   pnpm run docs            rewrite the docs
//   pnpm run docs --check    exit 1 if any doc is out of date (CI)
//
// Sources: results/numbers.json (pnpm numbers), deployments/<network>.json and -runs.json,
// docs/links.json (site and video URLs), contracts/otorga-account/src/{errors,local}.rs,
// contracts/otorga-referee/src/lib.rs.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const DOCS = ["README.md", "JUDGES.md", "CLAIMS.md", "PROOF.md", "SECURITY.md", "docs/CHALLENGE_CHECKLIST.md"];
const REPO = "https://github.com/RaYYeR220/otorga";
const read = (p) => readFileSync(join(root, p), "utf8");
const json = (p) => JSON.parse(read(p));
const opt = (p) => (existsSync(join(root, p)) ? json(p) : null);

const numbers = json("results/numbers.json");
const links = opt("docs/links.json") ?? {};
const nets = {};
for (const n of ["testnet", "mainnet"]) {
  const dep = opt(`deployments/${n}.json`);
  if (dep) nets[n] = { dep, runs: opt(`deployments/${n}-runs.json`) ?? {} };
}
const tn = nets.testnet;

// ---- values -----------------------------------------------------------------------------------
const v = {};
const fmt = (n) => Number(n).toLocaleString("en-US");
const usdc = (n) => Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (s) => `${s.slice(0, 8)}…`;
const tx = (network, hash) => `${nets[network].dep.explorer}/tx/${hash}`;
const contractLink = (network, id) => `[\`${id}\`](${nets[network].dep.explorer}/contract/${id})`;

// site and video
const site = links.site ? links.site.replace(/\/$/, "") : null;
v.site = site ? `[${site.replace(/^https?:\/\//, "")}](${site})` : "_site link pending_";
v.video = links.video ? `[watch the demo](${links.video})` : "_video link pending_";
for (const [key, path] of Object.entries({
  "link.try": "/try",
  "link.try.quiet": "/try?s=quiet",
  "link.try.pesos": "/try?s=pesos",
  "link.try.never": "/try?s=never",
  "link.proof": "/proof",
  "link.studio": "/studio",
})) {
  v[key] = site ? `[\`${path}\`](${site}${path})` : `\`${path}\` (site link pending)`;
}

// census
const c = numbers.census;
const sn = c.stalledNonTest;
v["census.ledger"] = fmt(c.snapshot.ledger);
v["census.date"] = c.snapshot.at.slice(0, 10);
v["census.time"] = `${c.snapshot.at.slice(0, 10)} ${c.snapshot.at.slice(11, 16)} UTC`;
v["census.escrows"] = fmt(c.escrows);
v["census.funded"] = fmt(c.fundedEver);
v["census.neverFunded"] = fmt(c.neverFunded);
v["census.moved"] = fmt(c.moved);
v["census.stalled"] = fmt(c.stalled.count);
v["census.stalledUsdc"] = usdc(c.stalled.usdc);
v["census.count"] = fmt(sn.count);
v["census.usdc"] = usdc(sn.usdc);
v["census.median"] = String(Math.floor(sn.daysSinceLastActivity.median));
v["census.min"] = String(Math.floor(sn.daysSinceLastActivity.min));
v["census.max"] = String(Math.floor(sn.daysSinceLastActivity.max));
v["census.over90"] = fmt(sn.waitingOver90Days);
v["census.deliveredUnpaid"] = fmt(sn.deliveredButUnpaid);
v["census.approvedUnreleased"] = fmt(sn.approvedButUnreleased);
v["census.untouched"] = fmt(sn.untouchedSinceInit);
v["census.openDisputes"] = fmt(sn.openDisputes);
v["census.archived"] = fmt(sn.balanceEntryArchived);
v["census.sameRoles"] = fmt(sn.sameApproverAndProvider);
v["census.kindfi"] = fmt(sn.kindfiDonationPots);
v["census.gib"] = (c.bigQueryBytesBilled / 2 ** 30).toFixed(1);

// tests
const t = numbers.tests;
v["tests.total"] = fmt(t.total);
v["tests.contracts"] = fmt(Object.values(t.contracts).reduce((a, b) => a + b, 0));
v["tests.packages"] = fmt(Object.values(t.packages).reduce((a, b) => a + b, 0));
for (const [k, n] of Object.entries({ ...t.contracts, ...t.packages })) v[`tests.${k}`] = fmt(n);

// error codes and constants straight from the contract sources
for (const [file, prefix] of [
  ["contracts/otorga-account/src/errors.rs", "err"],
  ["contracts/otorga-referee/src/lib.rs", "refErr"],
  ["contracts/otorga-factory/src/lib.rs", "facErr"],
]) {
  for (const m of read(file).matchAll(/^\s*(\w+)\s*=\s*(\d+),/gm)) v[`${prefix}.${m[1]}`] = `\`${m[1]}\` #${m[2]}`;
}
v["const.maxPriceAge"] = read("contracts/otorga-account/src/local.rs").match(/MAX_PRICE_AGE: u64 = (\d+)/)[1];
v["const.maxPriceAgeMin"] = String(Number(v["const.maxPriceAge"]) / 60);
v["const.minReview"] = read("contracts/otorga-common/src/lib.rs").match(/MIN_REVIEW_SECS: u64 = (\d+)/)[1];

// the /try scenarios, from the web app's demo server
{
  const demo = read("apps/web/lib/server/demo.ts");
  const num = (re) => demo.match(re)?.[1];
  v["demo.review"] = num(/REVIEW_SECS = (\d+)/);
  v["demo.deadline"] = num(/DEADLINE_SECS = (\d+)/);
  v["demo.amount"] = String(Number(num(/TOKEN_AMOUNT = ([\d_]+)n/).replace(/_/g, "")) / 1e7);
  const local = demo.match(/LOCAL = \{ currency: "(\w+)", amount: ([\d_]+)n \}/);
  v["demo.local"] = `${Number(local[2].replace(/_/g, "")) / 1e7} ${local[1]}`;
  v["demo.currency"] = local[1];
  const amount = BigInt(num(/TOKEN_AMOUNT = ([\d_]+)n/).replace(/_/g, ""));
  v["demo.net"] = String(Number(amount - (amount * 30n) / 10_000n) / 1e7);
  v["demo.fee"] = String(Number((amount * 30n) / 10_000n) / 1e7);
}

// deployments
for (const [network, { dep, runs }] of Object.entries(nets)) {
  v[`${network}.factory`] = contractLink(network, dep.factory);
  v[`${network}.release`] = dep.release ? `[${dep.release.tag}](${dep.release.url})` : "a local build";
  for (const k of ["account", "referee", "factory"]) v[`${network}.wasm.${k}`] = `\`${dep.wasm[k]}\``;
  v[`${network}.wasm.tw`] = `\`${dep.wasm.trustlessWorkEscrow}\``;
  const live = numbers.live[network];
  if (live) {
    v[`${network}.tx`] = fmt(live.transactions);
    v[`${network}.nativeReleases`] = fmt(live.nativeReleases);
    v[`${network}.refunds`] = fmt(live.deadlineRefunds);
    v[`${network}.local`] = fmt(live.localSettlements);
    v[`${network}.refusals`] = fmt(live.refusalsRecorded);
    v[`${network}.runs`] = fmt(Object.values(live.runs).reduce((a, b) => a + b, 0));
  }
  // the most recent on-chain refusal inside the review window, and the release that followed
  const list = network === "mainnet" ? runs.live ?? [] : runs.e2e ?? [];
  const e2e = list.filter((r) => r.factory === dep.factory).at(-1) ?? list.at(-1);
  if (e2e) {
    const find = (re) => e2e.steps.find((s) => re.test(s.step) && s.hash);
    const pick = (key, re) => {
      const s = find(re);
      if (s) v[`${network}.tx.${key}`] = `[\`${short(s.hash)}\`](${tx(network, s.hash)})`;
    };
    pick("early", /inside the review window/);
    pick("approve", /approve_milestone\(0\),? (with )?Proof::Rule/);
    pick("release", /release_milestone_funds\(0\),? (with )?Proof::Rule/);
    pick("local", /fire\(2\)/);
    pick("dispute", /dispute_milestone\(1\)/);
    pick("expire", /expire\(1\) -> referee/);
    v[`${network}.deal.e2e`] = contractLink(network, e2e.deal.account);
  }
}
// SEP-55 badge on stellar.expert, as last checked by hand (docs/links.json → sep55)
{
  const sp = links.sep55;
  const factory = nets.mainnet?.dep.factory;
  const page = factory ? ` ([factory on stellar.expert](https://stellar.expert/explorer/public/contract/${factory}))` : "";
  v.sep55 = !sp
    ? "not checked yet."
    : sp.verified
      ? `stellar.expert shows the mainnet contracts as verified (checked ${sp.checked})${page}.`
      : `not shown as verified yet: ${sp.note}${page}`;
}
// the mainnet deposit, from the live run's funding step
{
  const live = nets.mainnet?.runs.live?.at(-1);
  const m = live?.steps.map((x) => x.step.match(/fund_escrow ([\d.]+) USDC/)).find(Boolean);
  if (m) v["mainnet.usdc"] = m[1];
  const l = live?.steps.map((x) => x.step.match(/fire\(\d\): ([\d.]+ [A-Z]{3})/)).find(Boolean);
  if (l) v["mainnet.local"] = l[1];
}
v["mainnet.status"] = nets.mainnet
  ? `deployed: factory ${v["mainnet.factory"]}, ${v["mainnet.release"]}`
  : "not deployed yet: the scripts are ready (`scripts/deploy-mainnet.mjs`, `scripts/mainnet-runs.mjs`); mainnet rows appear here and in `pnpm verify` once they run";

// ---- blocks -----------------------------------------------------------------------------------
const CLAUSES = [
  ["silence", "Review window: released after silence"],
  ["deadline", "Deadline: refunded when nothing was delivered"],
  ["local", "Local value: paid at the Reflector rate"],
  ["refusal", "Refused on-chain (too early)"],
  ["sweep", "Leftover returned to the client (sweep)"],
  ["setup", "Deal setup: create, fund, deliver"],
  ["upkeep", "Keeper upkeep: TTL extension"],
];

function clauseOf(kind, step, deal) {
  if (/refused|inside the review window|early/.test(step)) return "refusal";
  if (deal) {
    if (/^(createDeal|fund|submit)/.test(step)) return "setup";
    return { A: "silence", B: "deadline", C: "local" }[deal] ?? "setup";
  }
  if (/^(keeper )?(extend|restore)/.test(step)) return "upkeep";
  if (/sweep/.test(step)) return "sweep";
  if (/^release/.test(step) || /release_milestone_funds|approve_milestone/.test(step)) return "silence";
  if (/dispute_milestone|expire/.test(step)) return "deadline";
  if (/fire\(\d\).*(local|Reflector)/i.test(step)) return "local";
  return "setup";
}

function proofTables(network) {
  const { runs } = nets[network];
  const rows = Object.fromEntries(CLAUSES.map(([k]) => [k, []]));
  for (const [kind, list] of Object.entries(runs)) {
    for (const run of list) {
      const when = run.ranAt.slice(0, 16).replace("T", " ");
      const label = `${kind} · ${when}`;
      for (const s of run.steps ?? []) {
        if (!s.hash) continue;
        const deal = typeof s.deal === "string" ? s.deal : null; // A/B/C in multi-deal runs
        rows[s.clause ?? clauseOf(kind, s.step, deal)].push(`| ${label} | ${deal ? `[${deal}] ` : ""}${s.step.replace(/\|/g, "\\|")} | [\`${short(s.hash)}\`](${tx(network, s.hash)}) |`);
      }
      for (const l of run.lines ?? []) {
        const hs = l.hashes ?? [];
        for (const [n, h] of hs.entries()) {
          // a native release is two transactions to Trustless Work: approve, then release
          const what = l.action === "release" && l.path === "native" && hs.length === 2 ? (n === 0 ? "approve_milestone" : "release_milestone_funds") : l.action;
          const target = l.i !== undefined ? (what === l.action ? ` milestone ${l.i}` : `(${l.i})`) : "";
          const step = `keeper ${what}${target}${l.labels ? ` (${l.labels.join(", ")})` : ""}${l.account ? ` on ${short(l.account)}` : ""}${l.path ? `, ${l.path} path` : ""}`;
          rows[clauseOf(kind, l.action, null)].push(`| ${label} | ${step} | [\`${short(h)}\`](${tx(network, h)}) |`);
        }
      }
    }
  }
  const out = [];
  for (const [k, title] of CLAUSES) {
    if (!rows[k].length) continue;
    out.push(`#### ${title} (${rows[k].length})`, "", "| run | step | transaction |", "|---|---|---|", ...rows[k], "");
  }
  return out.join("\n").trim();
}

function contractsTable(network) {
  const { dep } = nets[network];
  const lines = [
    "| | |",
    "|---|---|",
    `| factory | ${contractLink(network, dep.factory)} |`,
    `| contracts built from | ${dep.release ? `[release ${dep.release.tag}](${dep.release.url}) (SEP-55 build, [attestations](${REPO}/attestations))` : "a local build"} |`,
    `| otorga-account wasm | \`${dep.wasm.account}\` |`,
    `| otorga-referee wasm | \`${dep.wasm.referee}\` |`,
    `| otorga-factory wasm | \`${dep.wasm.factory}\` |`,
    `| Trustless Work escrow wasm | \`${dep.wasm.trustlessWorkEscrow}\` |`,
    `| USDC | ${contractLink(network, dep.usdc.contract)} |`,
    `| Reflector FX oracle | ${contractLink(network, dep.reflectorFx)} |`,
  ];
  if (dep.previous?.length) {
    for (const p of dep.previous) lines.push(`| earlier factory (${p.deployedAt.slice(0, 10)}, ${p.release ? p.release.tag : "pre-release build"}) | ${contractLink(network, p.factory)} |`);
  }
  return lines.join("\n");
}

function releaseTable() {
  if (!tn?.dep.release) return "_no release yet_";
  const tag = tn.dep.release.tag;
  const ver = tag.replace(/^v/, "");
  const rows = ["| wasm | sha256 |", "|---|---|"];
  for (const k of ["account", "referee", "factory"]) {
    const file = `otorga_${k}_v${ver}.wasm`;
    rows.push(`| [\`${file}\`](${REPO}/releases/download/${tag}/${file}) | \`${tn.dep.wasm[k]}\` |`);
  }
  return rows.join("\n");
}

v["block.proof.testnet"] = tn ? proofTables("testnet") : "_no testnet runs_";
v["block.proof.mainnet"] = nets.mainnet && Object.keys(nets.mainnet.runs).length ? proofTables("mainnet") : "";
v["block.contracts.testnet"] = tn ? contractsTable("testnet") : "";
v["block.contracts.mainnet"] = nets.mainnet ? contractsTable("mainnet") : `_${v["mainnet.status"]}_`;
v["block.release"] = releaseTable();
v["block.deploy.mainnet"] = nets.mainnet?.dep.transactions
  ? ["| deployment step | transaction |", "|---|---|", ...Object.entries(nets.mainnet.dep.transactions).map(([k, h]) => `| ${k} | [\`${short(h)}\`](${tx("mainnet", h)}) |`)].join("\n")
  : "";

// ---- render -----------------------------------------------------------------------------------
const check = process.argv.includes("--check");
let stale = 0;
const missing = new Set();
for (const doc of DOCS) {
  const path = join(root, doc);
  if (!existsSync(path)) continue;
  const before = readFileSync(path, "utf8");
  const after = before.replace(/<!-- n:([\w.-]+) -->([\s\S]*?)<!-- \/n -->/g, (all, key, old) => {
    if (!(key in v)) {
      missing.add(`${doc}: ${key}`);
      return all;
    }
    const val = v[key];
    return key.startsWith("block.") ? `<!-- n:${key} -->\n${val}\n<!-- /n -->` : `<!-- n:${key} -->${val}<!-- /n -->`;
  });
  if (after !== before) {
    stale++;
    if (!check) writeFileSync(path, after);
    console.log(`${check ? "out of date" : "rendered"}: ${doc}`);
  }
}
if (missing.size) {
  console.error(`unknown keys:\n  ${[...missing].join("\n  ")}`);
  process.exit(1);
}
if (check && stale) {
  console.error("docs are out of date: run `pnpm run docs`");
  process.exit(1);
}
if (!stale) console.log("docs up to date");
