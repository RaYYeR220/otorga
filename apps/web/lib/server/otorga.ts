import { type DealView, Otorga, keypairSigner } from "@otorga/sdk";
import { Keypair } from "@stellar/stellar-sdk";

import { type Net, deployment } from "../data";
import type { DealJson } from "../types";

const readers = new Map<Net, Otorga>();

function rpcUrl(net: Net): string | undefined {
  const env = net === "testnet" ? process.env.TESTNET_RPC_URL : process.env.MAINNET_RPC_URL;
  return env || deployment(net)?.rpc;
}

/** Options for a network that has a deployment file (the factory comes from the file). */
export function options(net: Net) {
  const dep = deployment(net);
  if (!dep) throw new Error(`Otorga is not deployed on ${net}`);
  return { network: net, rpcUrl: rpcUrl(net), factory: dep.factory } as const;
}

/** A read-only client. */
export function reader(net: Net): Otorga {
  let o = readers.get(net);
  if (!o) {
    o = new Otorga(options(net));
    readers.set(net, o);
  }
  return o;
}

export type Role = "client" | "provider" | "arbiter" | "keeper";

export class DemoUnavailable extends Error {}

let demoCache: Record<Role, Otorga> | null = null;

/** The /try demo's signers on testnet, from TRY_*_SECRET. */
export function demo(): Record<Role, Otorga> {
  if (demoCache) return demoCache;
  const secret = (name: string) => process.env[name]?.trim();
  const client = secret("TRY_CLIENT_SECRET");
  const provider = secret("TRY_PROVIDER_SECRET");
  const arbiter = secret("TRY_ARBITER_SECRET");
  const keeper = secret("TRY_KEEPER_SECRET") || arbiter;
  if (!client || !provider || !arbiter || !keeper) throw new DemoUnavailable("demo keys are not configured");
  const make = (s: string) => new Otorga({ ...options("testnet"), signer: keypairSigner(s) });
  demoCache = { client: make(client), provider: make(provider), arbiter: make(arbiter), keeper: make(keeper) };
  return demoCache;
}

export function demoKeypair(role: Role): Keypair {
  const name = role === "keeper" ? (process.env.TRY_KEEPER_SECRET ? "TRY_KEEPER_SECRET" : "TRY_ARBITER_SECRET") : `TRY_${role.toUpperCase()}_SECRET`;
  const s = process.env[name]?.trim();
  if (!s) throw new DemoUnavailable("demo keys are not configured");
  return Keypair.fromSecret(s);
}

export function demoPublic(): Record<Role, string> {
  const d = demo();
  return {
    client: d.client.signer!.publicKey,
    provider: d.provider.signer!.publicKey,
    arbiter: d.arbiter.signer!.publicKey,
    keeper: d.keeper.signer!.publicKey,
  };
}

export function dealJson(net: Net, v: DealView, due: { i: number; action: "Release" | "Expire" }[]): DealJson {
  const dep = deployment(net)!;
  return {
    network: net,
    explorer: dep.explorer,
    account: v.deal.account,
    escrow: v.deal.escrow,
    referee: v.deal.referee,
    lineage: v.lineage,
    title: v.terms.title,
    client: v.terms.client,
    provider: v.terms.provider,
    arbiter: v.terms.arbiter,
    token: v.terms.token,
    reflector: v.terms.reflector,
    termsHash: v.termsHash,
    escrowBalance: v.escrowBalance.toString(),
    milestones: v.milestones.map((m) => ({
      i: m.i,
      amount: m.terms.amount.toString(),
      reviewSecs: m.terms.reviewSecs,
      deadline: m.terms.deadline,
      settlement:
        m.terms.settlement.kind === "local"
          ? { kind: "local", currency: m.terms.settlement.currency, amount: m.terms.settlement.amount.toString() }
          : { kind: "token" },
      state: m.state,
      escrow: { ...m.escrow, amount: m.escrow.amount.toString() },
    })),
    due,
    now: Math.floor(Date.now() / 1000),
  };
}

const recent = new Map<string, { at: number; deal: Promise<DealJson> }>();

/**
 * Full view of a deal plus what a keeper could do now. Pages poll this; reads within two seconds
 * share one set of RPC calls. `fresh` skips that (right after a transaction).
 */
export async function loadDeal(net: Net, account: string, fresh = false): Promise<DealJson> {
  const key = `${net}:${account}`;
  const hit = recent.get(key);
  if (!fresh && hit && Date.now() - hit.at < 2000) return hit.deal;
  const o = reader(net);
  const deal = Promise.all([o.getDeal(account), o.due(account).catch(() => [])]).then(([v, due]) => dealJson(net, v, due));
  recent.set(key, { at: Date.now(), deal });
  deal.catch(() => recent.delete(key));
  if (recent.size > 500) for (const [k, v] of recent) if (Date.now() - v.at > 10_000) recent.delete(k);
  return deal;
}
