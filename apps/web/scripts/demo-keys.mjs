// Create and fund the testnet keys the /try demo signs with, and write them to .env.local.
//
//   node scripts/demo-keys.mjs            (testnet only; safe to re-run)
//
// client   creates and funds the demo deals (needs testnet USDC; bought on the testnet DEX)
// provider delivers; its USDC goes back to the client after every run
// arbiter  rules on objections
// keeper   fires due clauses; holds no role in any deal
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Asset, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const envFile = new URL("../.env.local", import.meta.url);
const dep = JSON.parse(readFileSync(new URL("../../../deployments/testnet.json", import.meta.url), "utf8"));
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
const USDC = new Asset("USDC", dep.usdc.issuer);
const TARGET = 60; // USDC on the client

const env = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
const get = (name) => env.match(new RegExp(`^${name}=(.*)$`, "m"))?.[1]?.trim();
const keys = {};
let out = env;
for (const role of ["CLIENT", "PROVIDER", "ARBITER", "KEEPER"]) {
  const name = `TRY_${role}_SECRET`;
  let secret = get(name);
  if (!secret) {
    secret = Keypair.random().secret();
    out += `${out && !out.endsWith("\n") ? "\n" : ""}${name}=${secret}\n`;
  }
  keys[role.toLowerCase()] = Keypair.fromSecret(secret);
}
writeFileSync(envFile, out);

async function exists(pk) {
  try {
    return await horizon.loadAccount(pk);
  } catch {
    return null;
  }
}

async function submit(kp, ops) {
  const acc = await horizon.loadAccount(kp.publicKey());
  let b = new TransactionBuilder(acc, { fee: "10000", networkPassphrase: Networks.TESTNET }).setTimeout(120);
  for (const op of ops) b = b.addOperation(op);
  const tx = b.build();
  tx.sign(kp);
  const r = await horizon.submitTransaction(tx);
  return r.hash;
}

for (const [role, kp] of Object.entries(keys)) {
  if (!(await exists(kp.publicKey()))) {
    const r = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
    if (!r.ok) throw new Error(`friendbot ${role}: ${r.status} ${await r.text()}`);
    console.log(`friendbot -> ${role}`);
  }
}

for (const role of ["client", "provider"]) {
  const kp = keys[role];
  const acc = await horizon.loadAccount(kp.publicKey());
  const has = acc.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === dep.usdc.issuer);
  if (!has) console.log(`trustline ${role}`, await submit(kp, [Operation.changeTrust({ asset: USDC })]));
}

const usdcOf = async (pk) =>
  Number((await horizon.loadAccount(pk)).balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === dep.usdc.issuer)?.balance ?? 0);

const have = await usdcOf(keys.client.publicKey());
if (have < TARGET) {
  const want = (TARGET - have).toFixed(7);
  const hash = await submit(keys.client, [
    Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: "9000",
      destination: keys.client.publicKey(),
      destAsset: USDC,
      destAmount: want,
      path: [],
    }),
  ]);
  console.log(`bought ${want} USDC on the testnet DEX`, hash);
}

for (const [role, kp] of Object.entries(keys)) {
  const acc = await horizon.loadAccount(kp.publicKey());
  const xlm = acc.balances.find((b) => b.asset_type === "native")?.balance;
  console.log(`${role.padEnd(8)} ${kp.publicKey()}  XLM ${xlm}  USDC ${await usdcOf(kp.publicKey())}`);
}
