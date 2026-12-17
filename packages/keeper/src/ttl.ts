/**
 * Keeping a deal alive. Soroban archives entries whose TTL runs out; an escrow whose token
 * balance entry is archived cannot pay out until someone restores it. The keeper watches every
 * entry a payout touches and extends (or restores) it in time.
 */
import { Address, Operation, SorobanDataBuilder, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import type { DealView, NetworkConfig, Otorga, TxResult } from "@otorga/sdk";

import type { TtlEntry } from "./plan.js";

function dataKey(contract: string, key: xdr.ScVal): xdr.LedgerKey {
  return xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(contract).toScAddress(),
      key,
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
}

const instance = (contract: string) => dataKey(contract, xdr.ScVal.scvLedgerKeyContractInstance());
const code = (hash: string) => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(hash, "hex") }));
const sym = (s: string) => xdr.ScVal.scvSymbol(s);

/** Every persistent entry a payout of this deal reads or writes. */
export function dealKeys(view: DealView): { label: string; key: xdr.LedgerKey }[] {
  const { account, referee, escrow } = view.deal;
  const keys = [
    { label: "escrow.instance", key: instance(escrow) },
    // Trustless Work V1 keeps the escrow in persistent `DataKey::Escrow`
    { label: "escrow.data", key: dataKey(escrow, xdr.ScVal.scvVec([sym("Escrow")])) },
    // the token contract's balance entry for the escrow: archived → no payout until restored
    { label: "escrow.balance", key: dataKey(view.terms.token, xdr.ScVal.scvVec([sym("Balance"), new Address(escrow).toScVal()])) },
    { label: "account.instance", key: instance(account) },
    { label: "referee.instance", key: instance(referee) },
  ];
  for (const m of view.milestones) {
    keys.push({ label: `account.milestone.${m.i}`, key: dataKey(account, xdr.ScVal.scvVec([sym("Milestone"), xdr.ScVal.scvU32(m.i)])) });
  }
  return keys;
}

/** The wasm code entries every deal on this network runs on. */
export function codeKeys(cfg: NetworkConfig): { label: string; key: xdr.LedgerKey }[] {
  const out = [{ label: "code.trustless-work", key: code(cfg.wasm.trustlessWorkEscrow) }];
  if (cfg.wasm.account) out.push({ label: "code.account", key: code(cfg.wasm.account) });
  if (cfg.wasm.referee) out.push({ label: "code.referee", key: code(cfg.wasm.referee) });
  return out;
}

/** Live-until ledger of each key (`undefined` when the entry does not exist). */
export async function readTtl(server: rpc.Server, keys: { label: string; key: xdr.LedgerKey }[]): Promise<{ entries: TtlEntry[]; latest: number }> {
  const res = await server.getLedgerEntries(...keys.map((k) => k.key));
  const live = new Map<string, number | undefined>();
  for (const e of res.entries) live.set(e.key.toXDR("base64"), e.liveUntilLedgerSeq);
  const entries = keys.map((k) => {
    const b64 = k.key.toXDR("base64");
    return { label: k.label, key: b64, liveUntil: live.get(b64) };
  });
  return { entries, latest: res.latestLedger };
}

async function footprintOp(
  otorga: Otorga,
  entries: TtlEntry[],
  build: (b: SorobanDataBuilder, keys: xdr.LedgerKey[]) => SorobanDataBuilder,
  op: xdr.Operation,
): Promise<TxResult> {
  const keys = entries.map((e) => xdr.LedgerKey.fromXDR(e.key, "base64"));
  const tx = new TransactionBuilder(await otorga.sourceAccount(), { fee: "100000", networkPassphrase: otorga.config.passphrase })
    .setSorobanData(build(new SorobanDataBuilder(), keys).build())
    .addOperation(op)
    .setTimeout(180)
    .build();
  const sim = await otorga.server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return otorga.send(rpc.assembleTransaction(tx, sim).build());
}

/** One `ExtendFootprintTTL` for all `entries` (read-only footprint). */
export function extend(otorga: Otorga, entries: TtlEntry[], extendTo: number): Promise<TxResult> {
  return footprintOp(otorga, entries, (b, k) => b.setReadOnly(k), Operation.extendFootprintTtl({ extendTo }));
}

/** One `RestoreFootprint` for all `entries` (read-write footprint). */
export function restore(otorga: Otorga, entries: TtlEntry[]): Promise<TxResult> {
  return footprintOp(otorga, entries, (b, k) => b.setReadWrite(k), Operation.restoreFootprint({}));
}
