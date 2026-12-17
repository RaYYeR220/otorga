#!/usr/bin/env node
/**
 * otorga-keeper — fire due Otorga clauses and keep deals from expiring.
 *
 *   OTORGA_KEEPER_SECRET=S… otorga-keeper --network testnet --once
 *   otorga-keeper --network testnet --once --dry-run          (no key needed)
 *
 * Options: --network testnet|mainnet, --once, --interval <s> (default 300), --dry-run,
 * --account <C…> (repeatable; default: every deal of the network's factory), --rpc-url <url>,
 * --threshold-days <n> (default 30), --extend-days <n> (default 90).
 * Prints one JSON line per action.
 */
import { parseArgs } from "node:util";

import { Keypair } from "@stellar/stellar-sdk";
import { type Network, Otorga, keypairSigner } from "@otorga/sdk";

import { runCycle } from "./keeper.js";

const { values } = parseArgs({
  options: {
    network: { type: "string", default: "testnet" },
    once: { type: "boolean", default: false },
    interval: { type: "string", default: "300" },
    "dry-run": { type: "boolean", default: false },
    account: { type: "string", multiple: true },
    "rpc-url": { type: "string" },
    "threshold-days": { type: "string" },
    "extend-days": { type: "string" },
  },
});

const network = values.network as Network;
const secret = process.env.OTORGA_KEEPER_SECRET;
const dryRun = values["dry-run"];
if (!secret && !dryRun) {
  console.error("otorga-keeper: set OTORGA_KEEPER_SECRET (or use --dry-run)");
  process.exit(2);
}
const otorga = new Otorga({
  network,
  rpcUrl: values["rpc-url"],
  signer: keypairSigner(secret ?? Keypair.random().secret()),
});

async function pass() {
  const lines = await runCycle({
    otorga,
    dryRun,
    accounts: values.account,
    thresholdDays: values["threshold-days"] ? Number(values["threshold-days"]) : undefined,
    extendDays: values["extend-days"] ? Number(values["extend-days"]) : undefined,
    log: (l) => console.log(JSON.stringify(l)),
  });
  return lines.filter((l) => !l.ok).length;
}

if (values.once) {
  const failures = await pass();
  process.exit(failures ? 1 : 0);
}
for (;;) {
  try {
    await pass();
  } catch (e) {
    console.log(JSON.stringify({ ts: new Date().toISOString(), network, action: "error", ok: false, error: String(e) }));
  }
  await new Promise((r) => setTimeout(r, Number(values.interval) * 1000));
}
