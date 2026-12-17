/** What the keeper should do for one deal, decided from state only (no network). */
import { type Deal, type DealView, type DueAction, isClosed } from "@otorga/sdk";

export type ClauseAction =
  /** Token milestone: Trustless Work approve + release, authorized by the account's Proof::Rule. */
  | { kind: "release"; deal: Deal; i: number; path: "native" | "fire" }
  /** Undelivered after the deadline: the account disputes and the referee refunds the client. */
  | { kind: "expire"; deal: Deal; i: number };

/** A deal still needs a keeper while any milestone is open. */
export function isPending(view: DealView): boolean {
  return view.milestones.some((m) => !isClosed(m));
}

/** Nothing to pay out or refund yet: the escrow holds no funds. */
export function isUnfunded(view: DealView): boolean {
  return view.escrowBalance <= 0n;
}

/**
 * Turn the account's own `due(now)` into keeper actions. Token milestones go through the native
 * path (Trustless Work called directly); local-value milestones through `fire`, which settles at
 * the Reflector rate in the same transaction.
 */
export function planClauses(view: DealView, due: DueAction[]): ClauseAction[] {
  const out: ClauseAction[] = [];
  for (const d of due) {
    const m = view.milestones[d.i];
    if (!m || isClosed(m)) continue;
    // Trustless Work pays a milestone only from a balance that covers it
    if (view.escrowBalance < m.escrow.amount) continue;
    if (d.action === "Release") {
      if (m.state.disputed || m.escrow.disputed) continue;
      out.push({ kind: "release", deal: view.deal, i: d.i, path: m.terms.settlement.kind === "local" ? "fire" : "native" });
    } else if (d.action === "Expire") {
      out.push({ kind: "expire", deal: view.deal, i: d.i });
    }
  }
  return out;
}

export interface TtlEntry {
  /** Human label, e.g. `escrow.balance`. */
  label: string;
  /** Base64 XDR of the ledger key. */
  key: string;
  /** Ledger the entry lives until; `undefined` when the entry does not exist. */
  liveUntil?: number;
}

export interface TtlPlan {
  /** Archived entries to restore before anything else. */
  restore: TtlEntry[];
  /** Live entries whose TTL runs out within the threshold. */
  extend: TtlEntry[];
}

/**
 * Archived (live-until in the past) → restore; expiring within `thresholdLedgers` → extend.
 * Entries that do not exist are left alone.
 */
export function planTtl(entries: TtlEntry[], latestLedger: number, thresholdLedgers: number): TtlPlan {
  const restore: TtlEntry[] = [];
  const extend: TtlEntry[] = [];
  for (const e of entries) {
    if (e.liveUntil === undefined) continue;
    if (e.liveUntil < latestLedger) restore.push(e);
    else if (e.liveUntil - latestLedger < thresholdLedgers) extend.push(e);
  }
  // a restored entry comes back with the minimum TTL: extend it in the same cycle
  return { restore, extend: [...extend, ...restore] };
}

/** Ledgers per day at ~5 s per ledger. */
export const LEDGERS_PER_DAY = 17_280;
