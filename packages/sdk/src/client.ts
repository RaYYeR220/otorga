import {
  Account,
  Address,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
  contract,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

import { namesAccount, signWithRule, twArgs } from "./auth.js";
import {
  type Deal,
  type DealRef,
  type DealTerms,
  type DealTermsInput,
  type DealView,
  type DueAction,
  type EscrowMilestone,
  type NativeTerms,
  stateFromNative,
  termsFromNative,
  termsToNative,
} from "./deal.js";
import { OtorgaError, contractErrorCode, fromSimulation } from "./errors.js";
import { type Network, type NetworkConfig, networks, twFeeAddress } from "./networks.js";
import { type Quote, isStale, localToToken, otherAsset } from "./reflector.js";
import type { Signer } from "./signers.js";
import { ACCOUNT_SPEC, FACTORY_SPEC, REFEREE_SPEC } from "./specs.js";

/** Read-only simulations need a source account but never touch it (the all-zero key). */
const NULL_ACCOUNT = StrKey.encodeEd25519PublicKey(Buffer.alloc(32));

export interface OtorgaOptions {
  network: Network;
  rpcUrl?: string;
  /** Needed for anything that sends a transaction. */
  signer?: Signer;
  /** Override the network's factory (e.g. a private deployment). */
  factory?: string;
}

export interface TxResult {
  hash: string;
  link: string;
  returnValue?: xdr.ScVal;
}

const json = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Otorga client: create deals, act as a party, fire clauses (as a keeper) and read state.
 *
 * ```ts
 * const otorga = new Otorga({ network: "testnet", signer: keypairSigner(secret) });
 * const deal = await otorga.createDeal({ title, provider, arbiter, milestones });
 * await otorga.fund(deal, 10_000_000n);
 * ```
 */
export class Otorga {
  readonly config: NetworkConfig;
  readonly server: rpc.Server;
  readonly signer?: Signer;
  readonly specs = {
    account: new contract.Spec(ACCOUNT_SPEC),
    referee: new contract.Spec(REFEREE_SPEC),
    factory: new contract.Spec(FACTORY_SPEC),
  };

  constructor(opts: OtorgaOptions) {
    const base = networks[opts.network];
    if (!base) throw new OtorgaError(`unknown network ${opts.network}`);
    this.config = { ...base, rpcUrl: opts.rpcUrl ?? base.rpcUrl, factory: opts.factory ?? base.factory };
    this.server = new rpc.Server(this.config.rpcUrl, { allowHttp: this.config.rpcUrl.startsWith("http://") });
    this.signer = opts.signer;
  }

  txLink(hash: string): string {
    return `${this.config.explorer}/tx/${hash}`;
  }

  // ---- transactions ----------------------------------------------------------------------------

  private requireSigner(): Signer {
    if (!this.signer) throw new OtorgaError("this call sends a transaction: pass a signer");
    return this.signer;
  }

  /** The signer's account, fresh (sequence number). */
  async sourceAccount(): Promise<Account> {
    return this.server.getAccount(this.requireSigner().publicKey);
  }

  /** A transaction with one operation from `source` (the null account for reads). */
  buildTx(op: xdr.Operation, source?: Account, fee = "1000000"): Transaction {
    return new TransactionBuilder(source ?? new Account(NULL_ACCOUNT, "0"), {
      fee,
      networkPassphrase: this.config.passphrase,
    })
      .addOperation(op)
      .setTimeout(180)
      .build();
  }

  /** Have the signer sign `tx`, submit it and wait for the result. */
  async send(tx: Transaction): Promise<TxResult> {
    const signer = this.requireSigner();
    const signed = await signer.signTransaction(tx.toXDR(), { networkPassphrase: this.config.passphrase });
    const ready = TransactionBuilder.fromXDR(signed, this.config.passphrase);
    const sent = await this.server.sendTransaction(ready);
    if (sent.status === "ERROR") {
      throw new OtorgaError(`transaction rejected: ${json(sent.errorResult)}`, { hash: sent.hash });
    }
    for (let i = 0; i < 90; i++) {
      const got = await this.server.getTransaction(sent.hash);
      if (got.status === "SUCCESS") return { hash: sent.hash, link: this.txLink(sent.hash), returnValue: got.returnValue };
      if (got.status === "FAILED") {
        const diag = json(got.diagnosticEventsXdr ?? []);
        const code = contractErrorCode(diag);
        throw new OtorgaError(`transaction failed${code ? ` (#${code})` : ""}: ${this.txLink(sent.hash)}`, {
          code,
          hash: sent.hash,
        });
      }
      await sleep(1000);
    }
    throw new OtorgaError(`transaction not confirmed: ${this.txLink(sent.hash)}`, { hash: sent.hash });
  }

  /** Restore archived entries named by a simulation's restore preamble. */
  async restore(preamble: { transactionData: { build(): xdr.SorobanTransactionData }; minResourceFee: string }): Promise<TxResult> {
    const fee = (BigInt(preamble.minResourceFee) + 1_000_000n).toString();
    const tx = new TransactionBuilder(await this.sourceAccount(), { fee, networkPassphrase: this.config.passphrase })
      .setSorobanData(preamble.transactionData.build())
      .addOperation(Operation.restoreFootprint({}))
      .setTimeout(180)
      .build();
    return this.send(tx);
  }

  /** Simulate, restoring archived state first if the network asks for it. */
  private async simulate(
    op: () => xdr.Operation,
    what: string,
    authMode?: "enforce" | "record",
  ): Promise<{ tx: Transaction; sim: rpc.Api.SimulateTransactionSuccessResponse }> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const tx = this.buildTx(op(), await this.sourceAccount());
      const sim = await this.server.simulateTransaction(tx, undefined, authMode);
      if (rpc.Api.isSimulationError(sim)) throw fromSimulation(`${sim.error}\n${json(sim.events ?? [])}`, what);
      if (rpc.Api.isSimulationRestore(sim)) {
        await this.restore(sim.restorePreamble);
        continue;
      }
      return { tx, sim };
    }
    throw new OtorgaError(`${what}: state still archived after a restore`);
  }

  /** Invoke `fn` on `contractId` as the signer. */
  async call(contractId: string, fn: string, args: xdr.ScVal[], what = fn): Promise<TxResult> {
    const { tx, sim } = await this.simulate(() => Operation.invokeContractFunction({ contract: contractId, function: fn, args }), what);
    return this.send(rpc.assembleTransaction(tx, sim).build());
  }

  /** Simulate a read-only call and return its raw result. */
  async read(contractId: string, fn: string, args: xdr.ScVal[] = []): Promise<xdr.ScVal> {
    const tx = this.buildTx(Operation.invokeContractFunction({ contract: contractId, function: fn, args }));
    const sim = await this.server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw fromSimulation(`${sim.error}\n${json(sim.events ?? [])}`, fn);
    if (!sim.result) throw new OtorgaError(`${fn}: no result`);
    return sim.result.retval;
  }

  /**
   * Native clause path: call Trustless Work's `fn` on `escrow` directly; the Otorga `account`
   * authorizes with `Proof::Rule` when its clause holds. The signer only pays the fee.
   */
  async native(escrow: string, account: string, fn: string, args: xdr.ScVal[]): Promise<TxResult> {
    const what = `${fn} through the account's clause`;
    const { sim: rec } = await this.simulate(() => Operation.invokeContractFunction({ contract: escrow, function: fn, args }), what, "record");
    const recorded = rec.result?.auth ?? [];
    if (!namesAccount(recorded, account)) throw new OtorgaError(`${what}: the escrow does not ask ${account} to authorize`);
    const latest = (await this.server.getLatestLedger()).sequence;
    const auth = signWithRule(recorded, account, latest + 60);
    const { tx, sim } = await this.simulate(
      () => Operation.invokeContractFunction({ contract: escrow, function: fn, args, auth }),
      what,
      "enforce",
    );
    return this.send(rpc.assembleTransaction(tx, sim).build());
  }

  // ---- deals -------------------------------------------------------------------------------------

  private requireFactory(): string {
    if (!this.config.factory) throw new OtorgaError(`no Otorga factory on ${this.config.network} yet`);
    return this.config.factory;
  }

  private fullTerms(t: DealTermsInput): DealTerms {
    return {
      ...t,
      client: t.client ?? this.requireSigner().publicKey,
      token: t.token ?? this.config.usdc.contract,
      reflector: t.reflector ?? this.config.reflectorFx,
    };
  }

  /**
   * Create a deal: a Trustless Work escrow from Trustless Work's own wasm, its Otorga account and
   * referee, in one transaction. The signer is the creator (and the client unless `terms.client`).
   */
  async createDeal(terms: DealTermsInput, opts: { salt?: Uint8Array } = {}): Promise<Deal & TxResult> {
    const factory = this.requireFactory();
    const salt = Buffer.from(opts.salt ?? crypto.getRandomValues(new Uint8Array(32)));
    const args = this.specs.factory.funcArgsToScVals("create_deal", {
      creator: this.requireSigner().publicKey,
      terms: termsToNative(this.fullTerms(terms)),
      salt,
    });
    const r = await this.call(factory, "create_deal", args, "create_deal");
    const deal = this.specs.factory.funcResToNative("create_deal", r.returnValue!) as Deal;
    return { ...deal, ...r };
  }

  /**
   * `(account, referee)` the factory deploys for `creator`, `terms` and `salt`: name them in an
   * escrow's roles. The addresses commit to the exact terms.
   */
  async predict(creator: string, terms: DealTermsInput, salt: Uint8Array): Promise<{ account: string; referee: string }> {
    const args = this.specs.factory.funcArgsToScVals("predict", {
      creator,
      terms: termsToNative(this.fullTerms({ client: creator, ...terms })),
      salt: Buffer.from(salt),
    });
    const [account, referee] = scValToNative(await this.read(this.requireFactory(), "predict", args)) as [string, string];
    return { account, referee };
  }

  /** Bind an Otorga account + referee to an escrow created elsewhere whose roles name `predict(signer, terms, salt)`. */
  async attach(escrow: string, terms: DealTermsInput, salt: Uint8Array): Promise<Deal & TxResult> {
    const args = this.specs.factory.funcArgsToScVals("attach", {
      creator: this.requireSigner().publicKey,
      escrow,
      terms: termsToNative(this.fullTerms(terms)),
      salt: Buffer.from(salt),
    });
    const r = await this.call(this.requireFactory(), "attach", args, "attach");
    return { ...(this.specs.factory.funcResToNative("attach", r.returnValue!) as Deal), ...r };
  }

  /** Every deal the factory has created or attached, in order. */
  async deals(): Promise<Deal[]> {
    const factory = this.requireFactory();
    const count = Number(scValToNative(await this.read(factory, "deal_count")));
    const out: Deal[] = [];
    for (let i = 0; i < count; i++) {
      const d = scValToNative(await this.read(factory, "deal", [u32(i)])) as Deal | null;
      if (d) out.push(d);
    }
    return out;
  }

  /** Resolve an account address to its full deal. */
  async resolve(ref: DealRef): Promise<Deal & { lineage: DealView["lineage"] }> {
    const account = typeof ref === "string" ? ref : ref.account;
    const v = this.specs.account.funcResToNative("binding", await this.read(account, "binding")) as [
      string,
      string,
      { tag: "Testnet"; values: [string] } | { tag: "Mainnet" },
    ];
    const lineage = v[2].tag === "Testnet" ? { Testnet: (v[2] as { values: [string] }).values[0] } : ("Mainnet" as const);
    return { account, escrow: v[0], referee: v[1], lineage };
  }

  /**
   * Fund the escrow with `amount` (7 decimals) of its token. Anyone may fund. Refuses to put in
   * more than the milestones still need, unless `allowExcess` (any excess is returned by `sweep`).
   */
  async fund(deal: DealRef, amount: bigint, opts: { allowExcess?: boolean } = {}): Promise<TxResult> {
    const { escrow } = await this.resolve(deal);
    const expected = await this.read(escrow, "get_escrow");
    if (!opts.allowExcess) {
      const e = scValToNative(expected) as {
        milestones: { amount: bigint; flags: { released: boolean; resolved: boolean } }[];
        trustline: { address: string };
      };
      // only milestones still open need funds
      const open = e.milestones.filter((m) => !m.flags.released && !m.flags.resolved);
      const total = open.reduce((sum, m) => sum + BigInt(m.amount), 0n);
      const held = BigInt(scValToNative(await this.read(e.trustline.address, "balance", [new Address(escrow).toScVal()])));
      const need = total > held ? total - held : 0n;
      if (amount > need) {
        throw new OtorgaError(`funding ${amount} would put more than the ${need} the open milestones still need`);
      }
    }
    const signer = this.requireSigner().publicKey;
    return this.call(escrow, "fund_escrow", [new Address(signer).toScVal(), expected, nativeToScVal(amount, { type: "i128" })], "fund_escrow");
  }

  /** Anyone: once every milestone is closed, return what is left in the escrow to the client. */
  async sweep(deal: DealRef): Promise<TxResult> {
    const { referee } = await this.resolve(deal);
    return this.call(referee, "sweep", [], "sweep");
  }

  /** Anyone: pay the client a local-value remainder the account holds after a failed transfer. */
  claim(deal: DealRef): Promise<TxResult> {
    return this.call(this.account(deal), "claim", [], "claim");
  }

  private account(deal: DealRef): string {
    return typeof deal === "string" ? deal : deal.account;
  }

  /** Provider delivers milestone `i` (starts its review window). */
  submit(deal: DealRef, i: number, evidence: string): Promise<TxResult> {
    return this.call(this.account(deal), "submit", this.specs.account.funcArgsToScVals("submit", { i, evidence }), `submit(${i})`);
  }

  /** Client approves milestone `i` now. */
  approve(deal: DealRef, i: number): Promise<TxResult> {
    return this.call(this.account(deal), "approve", this.specs.account.funcArgsToScVals("approve", { i }), `approve(${i})`);
  }

  /** Client or provider (the signer) disputes milestone `i`; the arbiter rules through the referee. */
  dispute(deal: DealRef, i: number, reason: string): Promise<TxResult> {
    const by = this.requireSigner().publicKey;
    return this.call(this.account(deal), "dispute", this.specs.account.funcArgsToScVals("dispute", { i, by, reason }), `dispute(${i})`);
  }

  /** Anyone: release milestone `i` after its review window passed in silence (settles local value). */
  fire(deal: DealRef, i: number): Promise<TxResult> {
    return this.call(this.account(deal), "fire", this.specs.account.funcArgsToScVals("fire", { i }), `fire(${i})`);
  }

  /** Anyone: refund milestone `i` after its deadline passed undelivered. */
  expire(deal: DealRef, i: number): Promise<TxResult> {
    return this.call(this.account(deal), "expire", this.specs.account.funcArgsToScVals("expire", { i }), `expire(${i})`);
  }

  /** Arbiter (the signer) rules on a disputed milestone: `toProvider` to the provider, the rest to the client. */
  async rule(deal: DealRef, i: number, toProvider: bigint): Promise<TxResult> {
    const { referee } = await this.resolve(deal);
    return this.call(referee, "rule", this.specs.referee.funcArgsToScVals("rule", { i, to_provider: toProvider }), `rule(${i})`);
  }

  /**
   * Keeper path: approve (if needed) and release milestone `i` by calling Trustless Work directly,
   * authorized by the account's `Proof::Rule`. Token-settled milestones only; local value settles
   * through `fire`.
   */
  async fireNative(deal: DealRef, i: number): Promise<{ approve?: TxResult; release: TxResult }> {
    const d = await this.resolve(deal);
    const escrow = scValToNative(await this.read(d.escrow, "get_escrow")) as { milestones: { flags: { approved: boolean } }[] };
    const m = escrow.milestones[i];
    if (!m) throw new OtorgaError(`no milestone ${i}`);
    let approve: TxResult | undefined;
    if (!m.flags.approved) approve = await this.native(d.escrow, d.account, "approve_milestone", twArgs.approve(i, d.account));
    const fee = typeof d.lineage === "object" ? d.lineage.Testnet : undefined;
    const release = await this.native(d.escrow, d.account, "release_milestone_funds", twArgs.release(i, d.account, fee));
    return { approve, release };
  }

  /** Everything about a deal: terms, per-milestone clause state and the escrow's own flags. */
  async getDeal(account: string): Promise<DealView> {
    const d = await this.resolve(account);
    const spec = this.specs.account;
    const terms = termsFromNative(spec.funcResToNative("terms", await this.read(account, "terms")) as NativeTerms);
    const hash = spec.funcResToNative("terms_hash", await this.read(account, "terms_hash")) as Buffer;
    const escrow = scValToNative(await this.read(d.escrow, "get_escrow")) as {
      milestones: {
        amount: bigint;
        receiver: string;
        status: string;
        evidence: string;
        flags: { approved: boolean; disputed: boolean; released: boolean; resolved: boolean };
      }[];
    };
    const balance = BigInt(scValToNative(await this.read(terms.token, "balance", [new Address(d.escrow).toScVal()])));
    const milestones = [];
    for (let i = 0; i < terms.milestones.length; i++) {
      const state = stateFromNative(spec.funcResToNative("state", await this.read(account, "state", [u32(i)])) as never);
      const m = escrow.milestones[i];
      const em: EscrowMilestone = {
        amount: BigInt(m.amount),
        receiver: m.receiver,
        status: m.status,
        evidence: m.evidence,
        ...m.flags,
      };
      milestones.push({ i, terms: terms.milestones[i], state, escrow: em });
    }
    return {
      deal: { account, referee: d.referee, escrow: d.escrow },
      lineage: d.lineage,
      terms,
      termsHash: Buffer.from(hash).toString("hex"),
      escrowBalance: balance,
      milestones,
    };
  }

  /** What a keeper can do on this deal at `now` (unix seconds, default: now). */
  async due(account: string, now = Math.floor(Date.now() / 1000)): Promise<DueAction[]> {
    const v = await this.read(account, "due", [nativeToScVal(BigInt(now), { type: "u64" })]);
    const list = this.specs.account.funcResToNative("due", v) as [number, { tag: string } | string][];
    return list.map(([i, a]) => ({ i: Number(i), action: (typeof a === "string" ? a : a.tag) as DueAction["action"] }));
  }

  /** What `amount` (7 decimals) of `currency` is worth in the token at the live Reflector rate. */
  async quoteLocal(currency: string, amount: bigint, now = Math.floor(Date.now() / 1000)): Promise<Quote> {
    const oracle = this.config.reflectorFx;
    const p = scValToNative(await this.read(oracle, "lastprice", [otherAsset(currency)])) as { price: bigint; timestamp: bigint } | null;
    if (!p) throw new OtorgaError(`Reflector has no ${currency} price on ${this.config.network}`, { code: 119 });
    const decimals = Number(scValToNative(await this.read(oracle, "decimals")));
    const price = BigInt(p.price);
    const timestamp = Number(p.timestamp);
    return { currency, amount, usdc: localToToken(amount, price, decimals), price, decimals, timestamp, stale: isStale(timestamp, now) };
  }

  /** Trustless Work fee address for this network's build (testnet only). */
  get twFeeAddress(): string | undefined {
    return twFeeAddress(this.config);
  }
}
