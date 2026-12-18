// One live Otorga deal on testnet through all three clauses, with real USDC and the real
// Trustless Work testnet build and Reflector FX oracle:
//
//   m0  silence     provider submits, client stays quiet, a keeper with no role calls Trustless
//                   Work's approve_milestone + release_milestone_funds directly (Proof::Rule)
//   m1  deadline    nothing submitted by the deadline, the keeper opens the dispute on Trustless
//                   Work directly (Proof::Rule), then expire() has the referee refund the client
//   m2  local value priced in BRL, fire() pays the provider the exact BRL amount at the live
//                   Reflector rate and returns the rest of the buffer to the client
//
// It also records the early attempts the account refuses. Every hash goes to
// deployments/testnet-runs.json.
//
//   node scripts/e2e-testnet.mjs
// Identities (stellar-cli): otorga-t-client, otorga-t-provider, otorga-t-arbiter, otorga-t-keeper.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  Address,
  Keypair,
  Operation,
  SorobanDataBuilder,
  TransactionBuilder,
  contract,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const root = new URL("../", import.meta.url);
const dep = JSON.parse(readFileSync(new URL("deployments/testnet.json", root), "utf8"));
const server = new rpc.Server(dep.rpc);
const FEE_WALLET = dep.lineage.Testnet;
// specs of the deployed wasms: the release assets when the deployment came from a release
const wasmPath = (name) =>
  dep.release
    ? `scripts/.release/${dep.release.tag}/${name}_v${dep.release.tag.slice(1)}.wasm`
    : `contracts/target/wasm32v1-none/release/${name}.wasm`;
const spec = (name) => contract.Spec.fromWasm(readFileSync(new URL(wasmPath(name), root)));
const factorySpec = spec("otorga_factory");
const accountSpec = spec("otorga_account");

const cli = (args) => execFileSync("stellar", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const key = (alias) => Keypair.fromSecret(cli(["keys", "secret", alias]));
const client = key("otorga-t-client");
const provider = key("otorga-t-provider");
const arbiter = key("otorga-t-arbiter");
const keeper = key("otorga-t-keeper");

const runs = [];
const tx = (h) => `${dep.explorer}/tx/${h}`;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const net = (amount) => amount - (amount * 30n) / 10_000n; // after the 0.3% Trustless Work fee
const json = (v) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
const record = (step, r, extra = {}) => {
  runs.push({ step, ok: r.ok, hash: r.hash ?? null, link: r.hash ? tx(r.hash) : null, ...extra });
  log(`${r.ok ? "OK  " : "FAIL"} ${step}${r.hash ? " " + tx(r.hash) : ""}${extra.error ? " " + extra.error : ""}`);
};

async function build(source, op) {
  const acc = await server.getAccount(source.publicKey());
  return new TransactionBuilder(acc, { fee: "1000000", networkPassphrase: dep.passphrase })
    .addOperation(op)
    .setTimeout(120)
    .build();
}

async function send(t, signer) {
  t.sign(signer);
  const r = await server.sendTransaction(t);
  if (r.status === "ERROR") throw new Error(`send ${r.hash}: ${json(r.errorResult)}`);
  for (let i = 0; i < 60; i++) {
    const g = await server.getTransaction(r.hash);
    if (g.status === "SUCCESS") return { ok: true, hash: r.hash, ret: g.returnValue };
    if (g.status === "FAILED") return { ok: false, hash: r.hash, g };
    await sleep(2);
  }
  throw new Error(`timeout ${r.hash}`);
}

// "failed account authentication with error … Error(Contract, #105)" (text) or {"contract":105} (JSON events)
const authError = (text) =>
  (text.match(/failed account authentication with error.{0,240}?(?:Error\(Contract, #|"contract":)(\d+)/) || [])[1];
const contractError = (text) => (text.match(/Error\(Contract, #(\d+)\)/) || [])[1];

async function invoke(signer, contractId, fn, args) {
  const op = Operation.invokeContractFunction({ contract: contractId, function: fn, args });
  const t = await build(signer, op);
  const sim = await server.simulateTransaction(t);
  if (rpc.Api.isSimulationError(sim)) return { ok: false, simError: sim.error };
  return send(rpc.assembleTransaction(t, sim).build(), signer);
}

async function read(contractId, fn, args = []) {
  const t = await build(keeper, Operation.invokeContractFunction({ contract: contractId, function: fn, args }));
  const sim = await server.simulateTransaction(t);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${fn}: ${sim.error}`);
  return scValToNative(sim.result.retval);
}

const usdc = async (a) => BigInt(await read(dep.usdc.contract, "balance", [new Address(a).toScVal()]));
const u32 = (n) => nativeToScVal(n, { type: "u32" });

// ---- keeper, native path: Trustless Work asks the account; the account answers Proof::Rule
const RULE = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Rule")]);

async function native(account, escrow, fn, args, { force = false } = {}) {
  const op0 = Operation.invokeContractFunction({ contract: escrow, function: fn, args });
  const rec = await server.simulateTransaction(await build(keeper, op0)); // recording: auth tree + nonce
  if (rpc.Api.isSimulationError(rec)) return { ok: false, simError: rec.error };
  const exp = (await server.getLatestLedger()).sequence + 60;
  const auth = rec.result.auth.map((e) => {
    const c = e.credentials;
    const a = c.type === "sorobanCredentialsAddressV2" ? c.addressV2 : c.type === "sorobanCredentialsAddress" ? c.address : null;
    if (!a || Address.fromScAddress(a.address).toString() !== account) return e;
    const signed = new xdr.SorobanAddressCredentials({ address: a.address, nonce: a.nonce, signatureExpirationLedger: exp, signature: RULE });
    return new xdr.SorobanAuthorizationEntry({
      credentials: c.type === "sorobanCredentialsAddressV2"
        ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(signed)
        : xdr.SorobanCredentials.sorobanCredentialsAddress(signed),
      rootInvocation: e.rootInvocation,
    });
  });
  const t1 = await build(keeper, Operation.invokeContractFunction({ contract: escrow, function: fn, args, auth }));
  const enf = await server.simulateTransaction(t1, undefined, "enforce"); // runs __check_auth
  if (!rpc.Api.isSimulationError(enf)) return send(rpc.assembleTransaction(t1, enf).build(), keeper);
  if (!force) return { ok: false, simError: enf.error };
  // submit anyway so the refusal is on-chain: recorded footprint + the account's own entries
  const td = rec.transactionData.build();
  const fp = td.resources.footprint;
  const seen = new Set([...fp.readOnly, ...fp.readWrite].map((k) => json(k)));
  const accountAddr = new Address(account).toScAddress();
  const extra = [
    xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
      contract: accountAddr, key: xdr.ScVal.scvLedgerKeyContractInstance(), durability: xdr.ContractDataDurability.persistent,
    })),
    xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(dep.wasm.account, "hex") })),
    xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
      contract: accountAddr,
      key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Milestone"), xdr.ScVal.scvU32(args[0]?.u32 ?? 0)]),
      durability: xdr.ContractDataDurability.persistent,
    })),
  ].filter((k) => !seen.has(json(k)));
  const sd = new SorobanDataBuilder(td);
  sd.setReadOnly([...fp.readOnly, ...extra]);
  sd.setResources(Number(td.resources.instructions) + 6_000_000, Number(td.resources.diskReadBytes) + 20_000, Number(td.resources.writeBytes) + 4_000);
  sd.setResourceFee(BigInt(rec.minResourceFee) * 3n + 3_000_000n);
  const forced = TransactionBuilder.cloneFrom(t1, { fee: "100", sorobanData: sd.build() }).build();
  const r = await send(forced, keeper);
  return { ...r, simError: enf.error, chain: r.g ? json(r.g.diagnosticEventsXdr ?? []) : "" };
}

async function waitUntil(ts, why) {
  const wait = Number(ts) - Math.floor(Date.now() / 1000) + 7;
  if (wait > 0) {
    log(`waiting ${wait}s (${why})`);
    await sleep(wait);
  }
}

// ---- setup: trustlines and testnet USDC
function ensureUsdc() {
  const asset = `USDC:${dep.usdc.issuer}`;
  for (const who of ["otorga-t-client", "otorga-t-provider"]) {
    try {
      cli(["tx", "new", "change-trust", "--source", who, "--line", asset, "--network", "testnet"]);
    } catch { /* already trusted */ }
  }
}

const now = Math.floor(Date.now() / 1000);
const BRL_AMOUNT = 50_000_000n; // R$5.00
const terms = {
  title: "Otorga live testnet run",
  client: client.publicKey(),
  provider: provider.publicKey(),
  token: dep.usdc.contract,
  milestones: [
    { amount: 10_000_000n, review_secs: 60n, deadline: BigInt(now + 3600), settlement: { tag: "Token", values: undefined } },
    { amount: 10_000_000n, review_secs: 60n, deadline: BigInt(now + 240), settlement: { tag: "Token", values: undefined } },
    {
      amount: 15_000_000n, review_secs: 60n, deadline: 0n,
      settlement: { tag: "Local", values: [{ currency: "BRL", amount: BRL_AMOUNT }] },
    },
  ],
  arbiter: arbiter.publicKey(),
  reflector: dep.reflectorFx,
};
const total = terms.milestones.reduce((s, m) => s + m.amount, 0n);

ensureUsdc();
if ((await usdc(client.publicKey())) < total) {
  cli(["tx", "new", "path-payment-strict-send", "--source", "otorga-t-client", "--send-asset", "native",
    "--send-amount", "500000000", "--destination", client.publicKey(), "--dest-asset", `USDC:${dep.usdc.issuer}`,
    "--dest-min", "50000000", "--network", "testnet"]);
}
const bal0 = { client: await usdc(client.publicKey()), provider: await usdc(provider.publicKey()), feeWallet: await usdc(FEE_WALLET) };
log("start balances", json(bal0));

// 1. create the deal through the factory
const salt = randomBytes(32);
const created = await invoke(client, dep.factory, "create_deal",
  factorySpec.funcArgsToScVals("create_deal", { creator: client.publicKey(), terms, salt }));
const deal = scValToNative(created.ret);
record("factory.create_deal (TW escrow + account + referee)", created, { deal });

// 2. client funds the Trustless Work escrow
const expected = await build(keeper, Operation.invokeContractFunction({ contract: deal.escrow, function: "get_escrow", args: [] }))
  .then((t) => server.simulateTransaction(t)).then((s) => s.result.retval);
record("trustless-work.fund_escrow 3.5 USDC (client)", await invoke(client, deal.escrow, "fund_escrow",
  [new Address(client.publicKey()).toScVal(), expected, nativeToScVal(total, { type: "i128" })]));

// 3. provider delivers m0 and m2
for (const i of [0, 2]) {
  record(`account.submit(${i}) (provider)`, await invoke(provider, deal.account, "submit",
    accountSpec.funcArgsToScVals("submit", { i, evidence: `ipfs://otorga-e2e-m${i}` })));
}

// 4. too early: the account refuses
const early = await native(deal.account, deal.escrow, "approve_milestone", [u32(0), new Address(deal.account).toScVal()], { force: true });
record("keeper -> TW approve_milestone(0) inside the review window (refused)", early, {
  expected: "refused", error: `account error #${authError(early.chain ?? "") ?? contractError(early.simError ?? "")}`,
});
const earlyExpire = await invoke(keeper, deal.account, "expire", [u32(1)]);
runs.push({ step: "account.expire(1) before the deadline (refused in simulation)", ok: false, expected: "refused", error: `account error #${contractError(earlyExpire.simError ?? "")}` });
log(`OK   expire(1) early refused: #${contractError(earlyExpire.simError ?? "")}`);

// 5. silence: after the review window the keeper calls Trustless Work directly
const st0 = await read(deal.account, "state", [u32(0)]);
await waitUntil(BigInt(st0.submitted_at) + 60n, "review window of m0");
const before0 = await usdc(provider.publicKey());
record("keeper -> TW approve_milestone(0) with Proof::Rule", await native(deal.account, deal.escrow, "approve_milestone",
  [u32(0), new Address(deal.account).toScVal()]));
record("keeper -> TW release_milestone_funds(0) with Proof::Rule", await native(deal.account, deal.escrow, "release_milestone_funds",
  [new Address(deal.account).toScVal(), new Address(FEE_WALLET).toScVal(), u32(0)]), {
  providerReceived: String((await usdc(provider.publicKey())) - before0),
  expect: [
    { account: provider.publicKey(), delta: String(net(terms.milestones[0].amount)) },
    { account: FEE_WALLET, delta: String(terms.milestones[0].amount - net(terms.milestones[0].amount)) },
  ],
});

// 6. local value: fire() settles at the live Reflector rate
const price = await read(dep.reflectorFx, "lastprice", [xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), xdr.ScVal.scvSymbol("BRL")])]);
const pb = await usdc(provider.publicKey());
const cb = await usdc(client.publicKey());
const fired = await invoke(keeper, deal.account, "fire", [u32(2)]);
record("account.fire(2) local value R$5.00 at the Reflector BRL rate", fired, {
  reflector: { price: String(price.price), timestamp: Number(price.timestamp) },
  expectedToProvider: String((BRL_AMOUNT * BigInt(price.price)) / 10n ** 14n),
  providerReceived: String((await usdc(provider.publicKey())) - pb),
  clientReceived: String((await usdc(client.publicKey())) - cb),
  expect: [
    { account: provider.publicKey(), delta: String((BRL_AMOUNT * BigInt(price.price)) / 10n ** 14n) },
    { account: client.publicKey(), delta: String(net(terms.milestones[2].amount) - (BRL_AMOUNT * BigInt(price.price)) / 10n ** 14n) },
  ],
});

// 7. deadline: keeper opens the dispute on Trustless Work, expire() refunds through the referee
await waitUntil(terms.milestones[1].deadline, "deadline of m1");
record("keeper -> TW dispute_milestone(1) with Proof::Rule after the deadline",
  await native(deal.account, deal.escrow, "dispute_milestone", [u32(1), new Address(deal.account).toScVal()]));
const cr = await usdc(client.publicKey());
record("account.expire(1) -> referee resolves 100% to the client", await invoke(keeper, deal.account, "expire", [u32(1)]), {
  clientReceived: String((await usdc(client.publicKey())) - cr),
  expect: [{ account: client.publicKey(), delta: String(net(terms.milestones[1].amount)) }],
});

const escrowView = await read(deal.escrow, "get_escrow");
const bal1 = { client: await usdc(client.publicKey()), provider: await usdc(provider.publicKey()), feeWallet: await usdc(FEE_WALLET), escrow: await usdc(deal.escrow), account: await usdc(deal.account) };
log("end balances", json(bal1));

const out = {
  network: "testnet",
  ranAt: new Date().toISOString(),
  factory: dep.factory,
  deal,
  parties: { client: client.publicKey(), provider: provider.publicKey(), arbiter: arbiter.publicKey(), keeper: keeper.publicKey() },
  steps: runs,
  milestones: escrowView.milestones.map((m, i) => ({ i, status: m.status, flags: m.flags, amount: String(m.amount), receiver: m.receiver })),
  balances: { before: bal0, after: bal1 },
};
const file = new URL("deployments/testnet-runs.json", root);
let all = {};
try { all = JSON.parse(readFileSync(file, "utf8")); } catch { /* first run */ }
(all.e2e ??= []).push(JSON.parse(json(out)));
writeFileSync(file, JSON.stringify(all, null, 2) + "\n");
log("wrote deployments/testnet-runs.json");
