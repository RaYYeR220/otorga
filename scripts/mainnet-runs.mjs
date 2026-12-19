// Live Otorga run with real USDC: one deal, three milestones, one per clause.
//
//   m0  silence      0.10 USDC, review 120 s: the provider submits, the client stays quiet. A keeper
//                    with no role tries too early (refused on-chain, WindowOpen), then releases by
//                    calling Trustless Work's approve_milestone + release_milestone_funds directly,
//                    authorized by the account's Proof::Rule
//   m1  deadline     0.10 USDC, due in ~5 minutes, never submitted: the keeper opens the dispute on
//                    Trustless Work directly (Proof::Rule), expire() has the referee refund the client
//   m2  local value  priced in CLP (BRL on testnet), 0.12 USDC buffer: fire() pays the provider the
//                    exact local amount at the live Reflector rate, the rest goes back to the client
//
//   node scripts/mainnet-runs.mjs                plan only (balances, quotes, simulated create_deal)
//   node scripts/mainnet-runs.mjs --yes          run on mainnet
//   node scripts/mainnet-runs.mjs --network testnet --client otorga-t-client \
//        --provider otorga-t-provider --arbiter otorga-t-arbiter --keeper otorga-t-keeper \
//        --currency BRL --local-amount 0.5 --yes                       rehearsal on testnet
//
// Setup (with --yes): creates the provider account if needed (--provider-xlm from the client:
// reserve + USDC trustline + its own fees), adds the USDC trustline to both, and swaps just enough
// XLM to USDC on the Stellar DEX (path payment strict send, slippage floor) for the deposit. The
// arbiter never signs (nobody disputes) and needs no account. Records every hash in
// deployments/<network>-runs.json under "live" (testnet: "rehearsal").
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { Address, Operation, SorobanDataBuilder, TransactionBuilder, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import {
  Otorga,
  OtorgaError,
  contractErrorCode,
  keypairSigner,
  localToToken,
  signWithRule,
  termsToNative,
  twArgs,
} from "@otorga/sdk";

import { NETWORKS, accountExists } from "./deploy.mjs";

const { values } = parseArgs({
  options: {
    network: { type: "string", default: "mainnet" },
    client: { type: "string", default: "otorga-main" },
    provider: { type: "string", default: "otorga-main-provider" },
    arbiter: { type: "string", default: "otorga-main-arbiter" },
    keeper: { type: "string" },
    currency: { type: "string" },
    "local-amount": { type: "string", default: "80" },
    "provider-xlm": { type: "string", default: "2" },
    review: { type: "string", default: "120" },
    "deadline-in": { type: "string", default: "300" },
    yes: { type: "boolean", default: false },
  },
});

const network = values.network;
const net = NETWORKS[network];
const root = new URL("../", import.meta.url);
const depFile = new URL(`deployments/${network}.json`, root);
const dep = existsSync(depFile) ? JSON.parse(readFileSync(depFile, "utf8")) : null;
const currency = values.currency ?? (network === "mainnet" ? "CLP" : "BRL");
const REVIEW = Number(values.review);
const AMOUNTS = { silence: 1_000_000n, deadline: 1_000_000n, buffer: 1_200_000n }; // 0.10 / 0.10 / 0.12 USDC
const TOTAL = AMOUNTS.silence + AMOUNTS.deadline + AMOUNTS.buffer;
const localAmount = BigInt(Math.round(Number(values["local-amount"]) * 1e7));

const cli = (args) => execFileSync("stellar", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const secret = (alias) => cli(["keys", "secret", alias]);
const address = (alias) => cli(["keys", "address", alias]);
const netFlags = ["--rpc-url", net.rpc, "--network-passphrase", net.passphrase];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const now = () => Math.floor(Date.now() / 1000);
const json = (v) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
const after = (amount) => amount - (amount * 30n) / 10_000n; // 0.3% Trustless Work fee

const clientAddr = address(values.client);
const providerAddr = address(values.provider);
const arbiterAddr = address(values.arbiter); // never a party: the contracts refuse that
const keeperAlias = values.keeper ?? values.client;
const make = (alias) => new Otorga({ network, factory: dep?.factory, signer: keypairSigner(secret(alias)) });

async function horizon(path) {
  const r = await fetch(`${net.horizon}${path}`);
  return r.ok ? r.json() : null;
}
async function classic(a) {
  const acc = await horizon(`/accounts/${a}`);
  if (!acc) return null;
  const xlm = Number(acc.balances.find((b) => b.asset_type === "native")?.balance ?? 0);
  const usdc = acc.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === net.usdcIssuer);
  return { xlm, usdc: usdc ? Number(usdc.balance) : null };
}

const terms = (deadline) => ({
  title: `Otorga live: silence, deadline, ${currency}`,
  provider: providerAddr,
  arbiter: arbiterAddr,
  milestones: [
    { amount: AMOUNTS.silence, reviewSecs: REVIEW, deadline: 0, settlement: { kind: "token" } },
    { amount: AMOUNTS.deadline, reviewSecs: REVIEW, deadline, settlement: { kind: "token" } },
    { amount: AMOUNTS.buffer, reviewSecs: REVIEW, deadline: 0, settlement: { kind: "local", currency, amount: localAmount } },
  ],
});

// ---- plan ------------------------------------------------------------------------------------
const reader = new Otorga({ network, factory: dep?.factory });
const quote = await reader.quoteLocal(currency, localAmount).catch((e) => ({ error: e.message }));
console.log(`network ${network}, factory ${dep?.factory ?? "NOT DEPLOYED"}`);
const clientBal = await classic(clientAddr);
console.log(`client ${values.client} ${clientAddr}: ${json(clientBal)}`);
console.log(`provider ${values.provider} ${providerAddr}: ${json(await classic(providerAddr))}`);
console.log(`arbiter ${values.arbiter} ${arbiterAddr} (never signs)`);
console.log(`deposit: ${Number(TOTAL) / 1e7} USDC (m0 0.10, m1 0.10, m2 0.12 buffer)`);
console.log(
  `local value: ${values["local-amount"]} ${currency} →`,
  quote.error ?? `${Number(quote.usdc) / 1e7} USDC (round ${new Date(quote.timestamp * 1000).toISOString()}${quote.stale ? ", STALE" : ""})`,
);
if (!quote.error && quote.usdc >= after(AMOUNTS.buffer)) console.log("  note: the buffer does not cover the local amount; the provider would get the whole buffer");

if (dep?.factory && clientBal) {
  // what create_deal will cost: simulate it from the client
  const c = make(values.client);
  const args = c.specs.factory.funcArgsToScVals("create_deal", {
    creator: clientAddr,
    terms: termsToNative({ ...terms(now() + Number(values["deadline-in"])), client: clientAddr, token: net.usdc, reflector: net.reflectorFx }),
    salt: Buffer.alloc(32, 1),
  });
  const tx = c.buildTx(Operation.invokeContractFunction({ contract: dep.factory, function: "create_deal", args }), await c.sourceAccount());
  const sim = await c.server.simulateTransaction(tx);
  console.log("create_deal simulated:", rpc.Api.isSimulationError(sim) ? `ERROR ${sim.error.slice(0, 200)}` : `${Number(sim.minResourceFee) / 1e7} XLM`);
}

if (!values.yes) {
  console.log("\nplan only: run with --yes to send transactions");
  process.exit(0);
}
if (!dep?.factory) throw new Error(`deploy the factory on ${network} first (scripts/deploy-mainnet.mjs)`);
if (quote.error) throw new Error(quote.error);

const steps = [];
const note = (clause, step, r, extra = {}) => {
  steps.push({ clause, step, ok: true, hash: r.hash, link: r.link ?? `${net.explorer}/tx/${r.hash}`, ...extra });
  log(`OK   [${clause}] ${step} ${r.link ?? r.hash}`);
};

// ---- setup -----------------------------------------------------------------------------------
if (!(await accountExists(network, providerAddr))) {
  if (network === "testnet") cli(["keys", "fund", values.provider, "--network", "testnet"]);
  else {
    const stroops = String(Math.round(Number(values["provider-xlm"]) * 1e7));
    cli(["tx", "new", "create-account", ...netFlags, "--source", values.client, "--destination", providerAddr, "--starting-balance", stroops]);
  }
  log(`created provider account ${providerAddr}`);
}
for (const alias of [values.client, values.provider]) {
  const b = await classic(address(alias));
  if (b && b.usdc === null) {
    cli(["tx", "new", "change-trust", ...netFlags, "--source", alias, "--line", `USDC:${net.usdcIssuer}`]);
    log(`USDC trustline for ${alias}`);
  }
}
{
  const have = BigInt(Math.round(((await classic(clientAddr))?.usdc ?? 0) * 1e7));
  if (have < TOTAL) {
    const need = TOTAL - have + 50_000n; // a little over, for rounding
    const probe = await horizon(`/paths/strict-send?source_asset_type=native&source_amount=1&destination_assets=USDC%3A${net.usdcIssuer}`);
    const rate = Math.max(...(probe?._embedded?.records ?? []).map((p) => Number(p.destination_amount)));
    if (!Number.isFinite(rate) || rate <= 0) throw new Error("no XLM → USDC path on the DEX");
    const xlm = Math.ceil((Number(need) / 1e7 / rate) * 1.03 * 1e7); // 3% headroom over the quoted rate
    cli(["tx", "new", "path-payment-strict-send", ...netFlags, "--source", values.client, "--send-asset", "native",
      "--send-amount", String(xlm), "--destination", clientAddr, "--dest-asset", `USDC:${net.usdcIssuer}`,
      "--dest-min", String(need)]);
    log(`swapped ${xlm / 1e7} XLM → ≥ ${Number(need) / 1e7} USDC`);
  }
}

// ---- the keeper's early attempt, sent on-chain so the refusal is public ----------------------
async function refusedOnChain(o, escrow, account, fn, args, i) {
  const op = (auth) => Operation.invokeContractFunction({ contract: escrow, function: fn, args, ...(auth ? { auth } : {}) });
  const rec = await o.server.simulateTransaction(o.buildTx(op(), await o.sourceAccount()), undefined, "record");
  if (rpc.Api.isSimulationError(rec)) throw new Error(`record: ${rec.error}`);
  const auth = signWithRule(rec.result.auth, account, (await o.server.getLatestLedger()).sequence + 60);
  const t1 = o.buildTx(op(auth), await o.sourceAccount());
  const enf = await o.server.simulateTransaction(t1, undefined, "enforce");
  if (!rpc.Api.isSimulationError(enf)) throw new Error("expected the account to refuse");
  // the recorded footprint plus the entries __check_auth reads
  const td = rec.transactionData.build();
  const fp = td.resources.footprint;
  const seen = new Set([...fp.readOnly, ...fp.readWrite].map((k) => json(k)));
  const acc = new Address(account).toScAddress();
  const data = (key) =>
    xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: acc, key, durability: xdr.ContractDataDurability.persistent }));
  const extra = [
    data(xdr.ScVal.scvLedgerKeyContractInstance()),
    xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(dep.wasm.account, "hex") })),
    data(xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Milestone"), xdr.ScVal.scvU32(i)])),
  ].filter((k) => !seen.has(json(k)));
  const sd = new SorobanDataBuilder(td);
  sd.setReadOnly([...fp.readOnly, ...extra]);
  sd.setResources(Number(td.resources.instructions) + 6_000_000, Number(td.resources.diskReadBytes) + 20_000, Number(td.resources.writeBytes) + 4_000);
  sd.setResourceFee(BigInt(rec.minResourceFee) * 3n + 3_000_000n);
  const forced = TransactionBuilder.cloneFrom(t1, { fee: "100", sorobanData: sd.build() }).build();
  try {
    await o.send(forced);
  } catch (e) {
    if (e instanceof OtorgaError && e.hash) {
      return { hash: e.hash, link: o.txLink(e.hash), code: e.code ?? contractErrorCode(`${enf.error}\n${json(enf.events ?? [])}`) };
    }
    throw e;
  }
  throw new Error("the early attempt went through");
}

// ---- the deal --------------------------------------------------------------------------------
const client = make(values.client);
const provider = make(values.provider);
const keeper = make(keeperAlias);
const usdc = async (a) => BigInt(scValToNative(await reader.read(net.usdc, "balance", [new Address(a).toScVal()])));

const deadline = now() + Number(values["deadline-in"]);
const deal = await client.createDeal(terms(deadline));
note("setup", "factory.create_deal: Trustless Work escrow + account + referee, 3 milestones", deal, {
  deal: { account: deal.account, referee: deal.referee, escrow: deal.escrow },
});
note("setup", `trustless-work.fund_escrow ${Number(TOTAL) / 1e7} USDC (client)`, await client.fund(deal, TOTAL));
note("setup", "account.submit(0) (provider)", await provider.submit(deal, 0, "ipfs://otorga-live-m0"));
note("setup", "account.submit(2) (provider)", await provider.submit(deal, 2, "ipfs://otorga-live-m2"));

const early = await refusedOnChain(keeper, deal.escrow, deal.account, "approve_milestone", twArgs.approve(0, deal.account), 0);
steps.push({
  clause: "refusal",
  step: "keeper -> TW approve_milestone(0) inside the review window (refused)",
  ok: false,
  hash: early.hash,
  link: early.link,
  error: `account error #${early.code}`,
});
log(`OK   [refusal] early approve refused #${early.code} ${early.link}`);

// m0: silence, through Trustless Work directly
const submitted0 = (await reader.getDeal(deal.account)).milestones[0].state.submittedAt;
let wait = submitted0 + REVIEW + 7 - now();
if (wait > 0) {
  log(`waiting ${wait}s (review window)`);
  await sleep(wait);
}
const p0 = await usdc(providerAddr);
const fired = await keeper.fireNative(deal, 0);
if (fired.approve) note("silence", "keeper -> TW approve_milestone(0), Proof::Rule", fired.approve);
note("silence", "keeper -> TW release_milestone_funds(0), Proof::Rule", fired.release, {
  expect: [{ account: providerAddr, delta: String(after(AMOUNTS.silence)) }],
  observed: { provider: String((await usdc(providerAddr)) - p0) },
});

// m2: local value
const q0 = await reader.quoteLocal(currency, localAmount);
const [p2, c2] = [await usdc(providerAddr), await usdc(clientAddr)];
const fc = await keeper.fire(deal, 2);
const q1 = await reader.quoteLocal(currency, localAmount);
const toProvider = (await usdc(providerAddr)) - p2;
const toClient = (await usdc(clientAddr)) - c2;
const owed = [localToToken(localAmount, q0.price, q0.decimals), localToToken(localAmount, q1.price, q1.decimals)];
if (!owed.includes(toProvider) && toProvider !== after(AMOUNTS.buffer)) throw new Error(`settlement ${toProvider} matches no quoted rate ${owed}`);
note("local", `account.fire(2): ${values["local-amount"]} ${currency} at the Reflector rate`, fc, {
  reflector: { price: String(q1.price), timestamp: q1.timestamp },
  expect: [
    { account: providerAddr, delta: String(toProvider) },
    { account: clientAddr, delta: String(toClient) },
  ],
});

// m1: deadline
wait = deadline + 7 - now();
if (wait > 0) {
  log(`waiting ${wait}s (deadline)`);
  await sleep(wait);
}
note(
  "deadline",
  "keeper -> TW dispute_milestone(1) after the deadline, Proof::Rule",
  await keeper.native(deal.escrow, deal.account, "dispute_milestone", twArgs.dispute(1, deal.account)),
);
const c1 = await usdc(clientAddr);
const ex = await keeper.expire(deal, 1);
note("deadline", "account.expire(1) -> referee refunds the client", ex, {
  expect: [{ account: clientAddr, delta: String(after(AMOUNTS.deadline)) }],
  observed: { client: String((await usdc(clientAddr)) - c1) },
});

const view = await reader.getDeal(deal.account);
const runsFile = new URL(`deployments/${network}-runs.json`, root);
const all = existsSync(runsFile) ? JSON.parse(readFileSync(runsFile, "utf8")) : {};
const key = network === "mainnet" ? "live" : "rehearsal";
(all[key] ??= []).push({
  ranAt: new Date().toISOString(),
  factory: dep.factory,
  release: dep.release?.tag ?? null,
  parties: { client: clientAddr, provider: providerAddr, arbiter: arbiterAddr, keeper: address(keeperAlias) },
  deal: { account: deal.account, referee: deal.referee, escrow: deal.escrow },
  steps,
  final: {
    escrowBalance: String(view.escrowBalance),
    milestones: view.milestones.map((m) => ({ i: m.i, released: m.escrow.released, resolved: m.escrow.resolved })),
  },
});
writeFileSync(runsFile, JSON.stringify(all, null, 2) + "\n");
log(`wrote deployments/${network}-runs.json (${key}); escrow balance ${view.escrowBalance}`);
