import { type Otorga, OtorgaError, contractErrorCode, signWithRule } from "@otorga/sdk";
import {
  Address,
  Asset,
  Operation,
  SorobanDataBuilder,
  TransactionBuilder,
  humanizeEvents,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface TxEvent {
  contract?: string;
  topics: unknown[];
  data: unknown;
}

/** Contract events a successful transaction emitted. */
export async function txEvents(o: Otorga, hash: string): Promise<TxEvent[]> {
  for (let i = 0; i < 10; i++) {
    const got = await o.server.getTransaction(hash);
    if (got.status === "SUCCESS") {
      const contract = got.events?.contractEventsXdr?.flat() ?? [];
      const list = contract.length ? humanizeEvents(contract) : humanizeEvents(got.diagnosticEventsXdr ?? []).filter((e) => e.type === "contract");
      return list.map((e) => ({ contract: e.contractId, topics: e.topics, data: e.data }));
    }
    if (got.status === "FAILED") return [];
    await sleep(1000);
  }
  return [];
}

/** Token transfers in a transaction (SAC `transfer` events). */
export function transfers(events: TxEvent[], token: string): { from: string; to: string; amount: string }[] {
  return events
    .filter((e) => e.contract === token && e.topics[0] === "transfer")
    .map((e) => {
      const d = e.data as bigint | { amount?: bigint };
      const amount = typeof d === "object" && d !== null && "amount" in d ? d.amount : d;
      return { from: String(e.topics[1]), to: String(e.topics[2]), amount: String(amount ?? 0) };
    });
}

/** The Otorga event `name` (`released`, `ruled`…) in a transaction, data as plain strings. */
export function otorgaEvent(events: TxEvent[], name: string): Record<string, string> | undefined {
  const e = events.find((x) => x.topics[0] === "otorga" && x.topics[1] === name);
  if (!e) return undefined;
  const out: Record<string, string> = {};
  if (e.data && typeof e.data === "object") for (const [k, v] of Object.entries(e.data)) out[k] = String(v);
  return out;
}

export async function tokenBalance(o: Otorga, token: string, who: string): Promise<bigint> {
  return BigInt(scValToNative(await o.read(token, "balance", [new Address(who).toScVal()])));
}

/** A classic payment of `amount` (7 decimals) of the network's USDC, sent and confirmed. */
export async function payUsdc(o: Otorga, to: string, amount: bigint): Promise<string> {
  const asset = new Asset("USDC", o.config.usdc.issuer);
  const src = await o.sourceAccount();
  const tx = new TransactionBuilder(src, { fee: "10000", networkPassphrase: o.config.passphrase })
    .addOperation(Operation.payment({ destination: to, asset, amount: formatClassic(amount) }))
    .setTimeout(120)
    .build();
  return (await o.send(tx)).hash;
}

function formatClassic(v: bigint): string {
  const s = v.toString().padStart(8, "0");
  return `${s.slice(0, -7)}.${s.slice(-7)}`;
}

export interface Refusal {
  /** The contract refused in simulation. */
  refused: boolean;
  code?: number;
  /** The same call submitted anyway, failed on chain. */
  hash?: string;
  simError?: string;
}

function accountKeys(account: string, wasm: string, i: number): xdr.LedgerKey[] {
  const contract = new Address(account).toScAddress();
  return [
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract,
        key: xdr.ScVal.scvLedgerKeyContractInstance(),
        durability: xdr.ContractDataDurability.persistent,
      }),
    ),
    xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(wasm, "hex") })),
    xdr.LedgerKey.contractData(
      new xdr.LedgerKeyContractData({
        contract,
        key: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Milestone"), nativeToScVal(i, { type: "u32" })]),
        durability: xdr.ContractDataDurability.persistent,
      }),
    ),
  ];
}

/** Every ledger key some read-only calls touch, from their simulations' footprints. */
async function readKeys(o: Otorga, calls: { contract: string; fn: string; args?: xdr.ScVal[] }[]): Promise<xdr.LedgerKey[]> {
  const keys = new Map<string, xdr.LedgerKey>();
  for (const c of calls) {
    const sim = await o.server.simulateTransaction(o.buildTx(Operation.invokeContractFunction({ contract: c.contract, function: c.fn, args: c.args ?? [] })));
    if (!rpc.Api.isSimulationSuccess(sim)) continue;
    const fp = sim.transactionData.build().resources.footprint;
    for (const k of [...fp.readOnly, ...fp.readWrite]) keys.set(k.toXDR("base64"), k);
  }
  return [...keys.values()];
}

/**
 * What the account reads before a clause check can refuse: its instance and code, the
 * milestone record, and the escrow's own state (fire and expire read Trustless Work first).
 */
async function clauseKeys(o: Otorga, account: string, escrow: string, i: number): Promise<xdr.LedgerKey[]> {
  const u32 = nativeToScVal(i, { type: "u32" });
  const read = await readKeys(o, [
    { contract: account, fn: "state", args: [u32] },
    { contract: account, fn: "terms" },
    { contract: escrow, fn: "get_escrow" },
  ]);
  return [...read, ...accountKeys(account, await wasmOf(o, account), i)];
}

/** The wasm hash an Otorga account runs (from its instance entry). */
async function wasmOf(o: Otorga, account: string): Promise<string> {
  if (o.config.wasm.account) return o.config.wasm.account;
  const key = accountKeys(account, "00".repeat(32), 0)[0];
  const r = await o.server.getLedgerEntries(key);
  const data = r.entries[0]?.val as unknown as { contractData?: { val?: { instance?: { executable?: { wasmHash?: unknown } } } } };
  const h = data?.contractData?.val?.instance?.executable?.wasmHash;
  if (!h) throw new OtorgaError("cannot read the account's wasm hash");
  return Buffer.from(h as Uint8Array).toString("hex");
}

/** Send a transaction the network will reject, so the refusal is on the ledger with a hash. */
async function forceSend(o: Otorga, tx: ReturnType<Otorga["buildTx"]>, data: xdr.SorobanTransactionData, extra: xdr.LedgerKey[], fee: bigint): Promise<string | undefined> {
  const fp = data.resources.footprint;
  const id = (k: xdr.LedgerKey) => k.toXDR("base64");
  const seen = new Set([...fp.readOnly, ...fp.readWrite].map(id));
  const add = new Map<string, xdr.LedgerKey>();
  for (const k of extra) if (!seen.has(id(k))) add.set(id(k), k);
  const sd = new SorobanDataBuilder(data);
  sd.setReadOnly([...fp.readOnly, ...add.values()]);
  sd.setResources(
    Number(data.resources.instructions) + 8_000_000,
    Number(data.resources.diskReadBytes) + 20_000,
    Number(data.resources.writeBytes) + 4_000,
  );
  sd.setResourceFee(fee);
  const forced = TransactionBuilder.cloneFrom(tx, { fee: "100", sorobanData: sd.build() }).build();
  try {
    const r = await o.send(forced);
    return r.hash; // not expected
  } catch (e) {
    // "transaction failed" = included in a ledger and failed there; "rejected" never made it in
    if (e instanceof OtorgaError && e.hash && e.message.startsWith("transaction failed")) return e.hash;
    console.error("forced refusal not on chain:", e instanceof Error ? e.message.slice(0, 600) : e);
    return undefined;
  }
}

/**
 * Keeper path, too early: call Trustless Work's `fn` with the account's `Proof::Rule`. The
 * account's `__check_auth` refuses (105 WindowOpen while the review window is open). The refused
 * call is then submitted anyway so the failure is on chain.
 */
export async function refuseNative(o: Otorga, escrow: string, account: string, fn: string, args: xdr.ScVal[], i: number): Promise<Refusal> {
  // each build bumps the source's sequence: give every transaction a fresh copy of the account
  const op = (auth?: xdr.SorobanAuthorizationEntry[]) => Operation.invokeContractFunction({ contract: escrow, function: fn, args, auth });
  const rec = await o.server.simulateTransaction(o.buildTx(op(), await o.sourceAccount()), undefined, "record");
  if (rpc.Api.isSimulationError(rec)) return { refused: true, code: contractErrorCode(rec.error), simError: rec.error };
  if (!rpc.Api.isSimulationSuccess(rec) || !rec.result) return { refused: false };
  const latest = (await o.server.getLatestLedger()).sequence;
  const auth = signWithRule(rec.result.auth, account, latest + 60);
  const t1 = o.buildTx(op(auth), await o.sourceAccount());
  const enf = await o.server.simulateTransaction(t1, undefined, "enforce");
  if (!rpc.Api.isSimulationError(enf)) return { refused: false };
  const code = contractErrorCode(enf.error + "\n" + json(enf.events ?? []));
  const data = rec.transactionData.build();
  const hash = await forceSend(o, t1, data, await clauseKeys(o, account, escrow, i), BigInt(rec.minResourceFee) * 3n + 3_000_000n);
  return { refused: true, code, hash, simError: enf.error };
}

/**
 * Direct path, too early: `fire(i)` / `expire(i)` on the account. Simulation refuses
 * (105 WindowOpen / 108 DeadlineNotReached); the call is then submitted with the footprint the
 * clause check reads, and fails on chain the same way.
 */
export async function refuseDirect(o: Otorga, account: string, escrow: string, fn: "fire" | "expire", i: number): Promise<Refusal> {
  const src = await o.sourceAccount();
  const args = [nativeToScVal(i, { type: "u32" })];
  const tx = o.buildTx(Operation.invokeContractFunction({ contract: account, function: fn, args }), src);
  const sim = await o.server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationError(sim)) return { refused: false };
  const code = contractErrorCode(sim.error + "\n" + json(sim.events ?? []));
  const keys = await clauseKeys(o, account, escrow, i);
  const empty = new SorobanDataBuilder().build();
  const hash = await forceSend(o, tx, empty, keys, 4_000_000n);
  return { refused: true, code, hash, simError: sim.error };
}
