// Live Otorga runs with real USDC: three small deals, one per clause.
//
//   A  silence      0.20 USDC, review 120 s: provider submits, client stays quiet, a keeper releases
//                   by calling Trustless Work directly (Proof::Rule)
//   B  deadline     0.10 USDC, deadline in 240 s, nothing submitted: the keeper opens the dispute on
//                   Trustless Work directly (Proof::Rule), expire() has the referee refund the client
//   C  local value  priced in CLP (BRL on testnet), 0.30 USDC buffer: fire() pays the provider the
//                   exact local amount at the live Reflector rate, the rest goes back to the client
//
//   node scripts/mainnet-runs.mjs                plan only (balances, quotes, what would be sent)
//   node scripts/mainnet-runs.mjs --yes          run on mainnet
//   node scripts/mainnet-runs.mjs --network testnet --client otorga-t-client \
//        --provider otorga-t-provider --arbiter otorga-t-arbiter --currency BRL --yes   rehearsal
//
// Setup (with --yes, skipped with --skip-setup): creates the provider account if needed (3 XLM from
// the client), adds the USDC trustline to both, and swaps --swap-xlm XLM (default 3) to USDC on the
// Stellar DEX (path payment strict send, 2% slippage) when the client holds less than the deposits.
// Records every hash in deployments/<network>-runs.json under "live" (testnet: "rehearsal").
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { Address, scValToNative } from "@stellar/stellar-sdk";
import { Otorga, OtorgaError, keypairSigner, localToToken, twArgs } from "@otorga/sdk";

import { NETWORKS, accountExists } from "./deploy.mjs";

const { values } = parseArgs({
  options: {
    network: { type: "string", default: "mainnet" },
    client: { type: "string", default: "otorga-main" },
    provider: { type: "string", default: "otorga-main-provider" },
    arbiter: { type: "string", default: "otorga-main-arbiter" },
    keeper: { type: "string" },
    currency: { type: "string" },
    "local-amount": { type: "string", default: "200" },
    "swap-xlm": { type: "string", default: "3" },
    "skip-setup": { type: "boolean", default: false },
    yes: { type: "boolean", default: false },
  },
});

const network = values.network;
const net = NETWORKS[network];
const root = new URL("../", import.meta.url);
const depFile = new URL(`deployments/${network}.json`, root);
const dep = existsSync(depFile) ? JSON.parse(readFileSync(depFile, "utf8")) : null;
const currency = values.currency ?? (network === "mainnet" ? "CLP" : "BRL");
const REVIEW = 120;
const AMOUNTS = { silence: 2_000_000n, deadline: 1_000_000n, buffer: 3_000_000n }; // 0.20 / 0.10 / 0.30 USDC
const localAmount = BigInt(Math.round(Number(values["local-amount"]) * 1e7));

const cli = (args) => execFileSync("stellar", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const secret = (alias) => cli(["keys", "secret", alias]);
const address = (alias) => cli(["keys", "address", alias]);
const netFlags = ["--rpc-url", net.rpc, "--network-passphrase", net.passphrase];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const after = (amount) => amount - (amount * 30n) / 10_000n; // 0.3% Trustless Work fee

const clientAddr = address(values.client);
const providerAddr = address(values.provider);
const arbiterAddr = address(values.arbiter); // never a party: the contracts refuse that
const keeperAlias = values.keeper ?? values.client;
const make = (alias) =>
  new Otorga({ network, factory: dep?.factory, signer: keypairSigner(secret(alias)) });

async function horizon(path) {
  const r = await fetch(`${net.horizon}${path}`);
  return r.ok ? r.json() : null;
}
async function classicBalances(a) {
  const acc = await horizon(`/accounts/${a}`);
  if (!acc) return null;
  const xlm = Number(acc.balances.find((b) => b.asset_type === "native")?.balance ?? 0);
  const usdc = acc.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === net.usdcIssuer);
  return { xlm, usdc: usdc ? Number(usdc.balance) : null };
}

// ---- plan ------------------------------------------------------------------------------------
const reader = new Otorga({ network, factory: dep?.factory });
const quote = await reader.quoteLocal(currency, localAmount).catch((e) => ({ error: e.message }));
const total = AMOUNTS.silence + AMOUNTS.deadline + AMOUNTS.buffer;
console.log(`network ${network}, factory ${dep?.factory ?? "NOT DEPLOYED"}`);
console.log(`client ${values.client} ${clientAddr}: ${JSON.stringify(await classicBalances(clientAddr))}`);
console.log(`arbiter ${values.arbiter} ${arbiterAddr} (signs only if a party disputes)`);
console.log(`provider ${values.provider} ${providerAddr}: ${JSON.stringify(await classicBalances(providerAddr))}`);
console.log(`deposits: ${Number(total) / 1e7} USDC (A 0.20, B 0.10, C 0.30 buffer)`);
console.log(`local value: ${values["local-amount"]} ${currency} →`, quote.error ? quote.error : `${Number(quote.usdc) / 1e7} USDC at ${quote.price} (round ${new Date(quote.timestamp * 1000).toISOString()}${quote.stale ? ", STALE" : ""})`);
if (!quote.error && quote.usdc >= after(AMOUNTS.buffer)) console.log("  note: the buffer does not cover the local amount; the provider would get the whole buffer");

if (!values.yes) {
  console.log("\nplan only: run with --yes to send transactions");
  process.exit(0);
}
if (!dep?.factory) throw new Error(`deploy the factory on ${network} first (scripts/deploy-mainnet.mjs)`);
if (quote.error) throw new Error(quote.error);

// ---- setup -----------------------------------------------------------------------------------
if (!values["skip-setup"]) {
  if (!(await accountExists(network, providerAddr))) {
    if (network === "testnet") cli(["keys", "fund", values.provider, "--network", "testnet"]);
    else cli(["tx", "new", "create-account", ...netFlags, "--source", values.client, "--destination", providerAddr, "--starting-balance", "30000000"]);
    log(`created provider account ${providerAddr}`);
  }
  for (const alias of [values.client, values.provider]) {
    const b = await classicBalances(address(alias));
    if (b && b.usdc === null) {
      cli(["tx", "new", "change-trust", ...netFlags, "--source", alias, "--line", `USDC:${net.usdcIssuer}`]);
      log(`USDC trustline for ${alias}`);
    }
  }
  const have = (await classicBalances(clientAddr))?.usdc ?? 0;
  if (have * 1e7 < Number(total)) {
    const xlm = Number(values["swap-xlm"]);
    const paths = await horizon(`/paths/strict-send?source_asset_type=native&source_amount=${xlm}&destination_assets=USDC%3A${net.usdcIssuer}`);
    const best = Math.max(...(paths?._embedded?.records ?? []).map((p) => Number(p.destination_amount)));
    if (!Number.isFinite(best) || best <= 0) throw new Error("no XLM → USDC path on the DEX");
    const min = Math.floor(best * 0.98 * 1e7);
    cli(["tx", "new", "path-payment-strict-send", ...netFlags, "--source", values.client, "--send-asset", "native",
      "--send-amount", String(Math.round(xlm * 1e7)), "--destination", clientAddr, "--dest-asset", `USDC:${net.usdcIssuer}`,
      "--dest-min", String(min)]);
    log(`swapped ${xlm} XLM → ≥ ${min / 1e7} USDC`);
  }
}

// ---- deals -----------------------------------------------------------------------------------
const client = make(values.client);
const provider = make(values.provider);
const keeper = make(keeperAlias);
const usdc = async (a) => BigInt(scValToNative(await reader.read(net.usdc, "balance", [new Address(a).toScVal()])));
const steps = [];
const note = (deal, step, r, extra = {}) => {
  steps.push({ deal, step, ok: true, hash: r.hash, link: r.link, ...extra });
  log(`OK   [${deal}] ${step} ${r.link}`);
};
const refused = (deal, step, e) => {
  steps.push({ deal, step, ok: false, expected: "refused", error: e instanceof OtorgaError ? `${e.code} ${e.reason}` : String(e) });
  log(`OK   [${deal}] ${step} refused: ${e instanceof OtorgaError ? e.reason : e}`);
};
const now = () => Math.floor(Date.now() / 1000);
const terms = (title, milestone) => ({ title, provider: providerAddr, arbiter: arbiterAddr, milestones: [milestone] });

const A = await client.createDeal(terms("Otorga live: silence", { amount: AMOUNTS.silence, reviewSecs: REVIEW, deadline: now() + 3_600, settlement: { kind: "token" } }));
note("A", "createDeal", A);
note("A", "fund 0.20 USDC", await client.fund(A, AMOUNTS.silence));
const deadlineB = now() + 240;
const B = await client.createDeal(terms("Otorga live: deadline", { amount: AMOUNTS.deadline, reviewSecs: REVIEW, deadline: deadlineB, settlement: { kind: "token" } }));
note("B", "createDeal", B);
note("B", "fund 0.10 USDC", await client.fund(B, AMOUNTS.deadline));
const C = await client.createDeal(terms(`Otorga live: ${values["local-amount"]} ${currency}`, {
  amount: AMOUNTS.buffer, reviewSecs: REVIEW, deadline: 0, settlement: { kind: "local", currency, amount: localAmount },
}));
note("C", "createDeal", C);
note("C", "fund 0.30 USDC", await client.fund(C, AMOUNTS.buffer));

note("A", "submit(0)", await provider.submit(A, 0, "ipfs://otorga-live-a"));
note("C", "submit(0)", await provider.submit(C, 0, "ipfs://otorga-live-c"));
await keeper.fireNative(A, 0).then(
  () => { throw new Error("released inside the review window"); },
  (e) => refused("A", "keeper -> TW approve inside the review window", e),
);

const submittedA = (await reader.getDeal(A.account)).milestones[0].state.submittedAt;
const waitA = submittedA + REVIEW + 7 - now();
if (waitA > 0) { log(`waiting ${waitA}s (review window)`); await sleep(waitA); }

const pA = await usdc(providerAddr);
const fA = await keeper.fireNative(A, 0);
if (fA.approve) note("A", "keeper -> TW approve_milestone(0), Proof::Rule", fA.approve);
note("A", "keeper -> TW release_milestone_funds(0), Proof::Rule", fA.release, {
  expect: [{ account: providerAddr, delta: String(after(AMOUNTS.silence)) }],
  observed: { provider: String((await usdc(providerAddr)) - pA) },
});

const q0 = await reader.quoteLocal(currency, localAmount);
const [pC, cC] = [await usdc(providerAddr), await usdc(clientAddr)];
const fC = await keeper.fire(C, 0);
const q1 = await reader.quoteLocal(currency, localAmount);
const toProvider = (await usdc(providerAddr)) - pC;
const toClient = (await usdc(clientAddr)) - cC;
const owed = [localToToken(localAmount, q0.price, q0.decimals), localToToken(localAmount, q1.price, q1.decimals)];
if (!owed.includes(toProvider) && toProvider !== after(AMOUNTS.buffer)) throw new Error(`settlement ${toProvider} matches no quoted rate ${owed}`);
note("C", `account.fire(0): ${values["local-amount"]} ${currency} at the Reflector rate`, fC, {
  reflector: { price: String(q1.price), timestamp: q1.timestamp },
  expect: [{ account: providerAddr, delta: String(toProvider) }, { account: clientAddr, delta: String(toClient) }],
});

const waitB = deadlineB + 7 - now();
if (waitB > 0) { log(`waiting ${waitB}s (deadline)`); await sleep(waitB); }
note("B", "keeper -> TW dispute_milestone(0) after the deadline, Proof::Rule",
  await keeper.native(B.escrow, B.account, "dispute_milestone", twArgs.dispute(0, B.account)));
const cB = await usdc(clientAddr);
const eB = await keeper.expire(B, 0);
note("B", "account.expire(0) -> referee refunds the client", eB, {
  expect: [{ account: clientAddr, delta: String(after(AMOUNTS.deadline)) }],
  observed: { client: String((await usdc(clientAddr)) - cB) },
});

const runsFile = new URL(`deployments/${network}-runs.json`, root);
const all = existsSync(runsFile) ? JSON.parse(readFileSync(runsFile, "utf8")) : {};
const key = network === "mainnet" ? "live" : "rehearsal";
(all[key] ??= []).push({
  ranAt: new Date().toISOString(),
  factory: dep.factory,
  release: dep.release?.tag ?? null,
  parties: { client: clientAddr, provider: providerAddr, arbiter: arbiterAddr, keeper: address(keeperAlias) },
  deals: { A: { account: A.account, escrow: A.escrow }, B: { account: B.account, escrow: B.escrow }, C: { account: C.account, escrow: C.escrow } },
  steps,
});
writeFileSync(runsFile, JSON.stringify(all, null, 2) + "\n");
log(`wrote deployments/${network}-runs.json (${key})`);
