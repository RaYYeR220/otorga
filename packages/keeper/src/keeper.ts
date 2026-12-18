import { type DealView, type Otorga, OtorgaError } from "@otorga/sdk";

import { LEDGERS_PER_DAY, isPending, isUnfunded, planClauses, planTtl } from "./plan.js";
import { codeKeys, dealKeys, extend, readTtl, restore } from "./ttl.js";

export interface LogLine {
  ts: string;
  network: string;
  action: "release" | "expire" | "sweep" | "extend" | "restore" | "closed" | "unfunded" | "idle" | "error";
  account?: string;
  i?: number;
  path?: string;
  ok: boolean;
  dryRun?: boolean;
  hashes?: string[];
  labels?: string[];
  error?: string;
  code?: number;
}

export interface CycleOptions {
  otorga: Otorga;
  /** Plan and log only; send nothing. */
  dryRun?: boolean;
  /** Extend entries that would expire within this many days (default 30). */
  thresholdDays?: number;
  /** …to this many days from now (default 90). */
  extendDays?: number;
  /** Deals to watch (default: every deal the network's factory knows). */
  accounts?: string[];
  /** Unix seconds (default: now). */
  now?: number;
  log?: (line: LogLine) => void;
}

/** Clause errors that mean "not now", not "broken": no fallback for these. */
const NOT_NOW = new Set([103, 105, 106, 108, 110]);

/**
 * One keeper pass: for every pending deal, restore archived entries, extend the ones close to
 * expiry, then fire every due clause. One log line per action.
 */
export async function runCycle(opts: CycleOptions): Promise<LogLine[]> {
  const { otorga } = opts;
  const lines: LogLine[] = [];
  const emit = (l: Omit<LogLine, "ts" | "network">) => {
    const line = { ts: new Date().toISOString(), network: otorga.config.network, ...l };
    lines.push(line);
    opts.log?.(line);
  };
  const dryRun = !!opts.dryRun;
  const threshold = (opts.thresholdDays ?? 30) * LEDGERS_PER_DAY;
  const extendTo = (opts.extendDays ?? 90) * LEDGERS_PER_DAY;
  const fail = (e: unknown) => ({
    ok: false,
    error: e instanceof Error ? e.message : String(e),
    code: e instanceof OtorgaError ? e.code : undefined,
  });

  async function keepAlive(account: string | undefined, keys: Parameters<typeof readTtl>[1]) {
    const { entries, latest } = await readTtl(otorga.server, keys);
    const plan = planTtl(entries, latest, threshold);
    if (plan.restore.length) {
      const labels = plan.restore.map((e) => e.label);
      if (dryRun) emit({ action: "restore", account, labels, ok: true, dryRun });
      else {
        try {
          const r = await restore(otorga, plan.restore);
          emit({ action: "restore", account, labels, ok: true, hashes: [r.hash] });
        } catch (e) {
          emit({ action: "restore", account, labels, ...fail(e) });
        }
      }
    }
    if (plan.extend.length) {
      const labels = plan.extend.map((e) => e.label);
      if (dryRun) emit({ action: "extend", account, labels, ok: true, dryRun });
      else {
        try {
          const r = await extend(otorga, plan.extend, extendTo);
          emit({ action: "extend", account, labels, ok: true, hashes: [r.hash] });
        } catch (e) {
          emit({ action: "extend", account, labels, ...fail(e) });
        }
      }
    }
  }

  let accounts = opts.accounts;
  if (!accounts) {
    if (!otorga.config.factory) {
      emit({ action: "idle", ok: true, error: `no Otorga factory on ${otorga.config.network}` });
      return lines;
    }
    accounts = (await otorga.deals()).map((d) => d.account);
  }

  await keepAlive(undefined, codeKeys(otorga.config));

  for (const account of accounts) {
    let view: DealView;
    try {
      view = await otorga.getDeal(account);
    } catch (e) {
      emit({ action: "error", account, ...fail(e) });
      continue;
    }
    if (!isPending(view)) {
      // every milestone is closed: anything still in the escrow belongs to the client
      if (view.escrowBalance > 0n) {
        if (dryRun) emit({ action: "sweep", account, ok: true, dryRun });
        else {
          try {
            const r = await otorga.sweep(account);
            emit({ action: "sweep", account, ok: true, hashes: [r.hash] });
          } catch (e) {
            emit({ action: "sweep", account, ...fail(e) });
          }
        }
      } else emit({ action: "closed", account, ok: true });
      continue;
    }
    if (isUnfunded(view)) {
      emit({ action: "unfunded", account, ok: true });
      continue;
    }
    await keepAlive(account, dealKeys(view));

    const due = await otorga.due(account, opts.now);
    for (const a of planClauses(view, due)) {
      if (dryRun) {
        emit({ action: a.kind, account, i: a.i, path: a.kind === "release" ? a.path : "expire", ok: true, dryRun });
        continue;
      }
      try {
        if (a.kind === "expire") {
          const r = await otorga.expire(account, a.i);
          emit({ action: "expire", account, i: a.i, path: "expire", ok: true, hashes: [r.hash] });
        } else if (a.path === "fire") {
          const r = await otorga.fire(account, a.i);
          emit({ action: "release", account, i: a.i, path: "fire", ok: true, hashes: [r.hash] });
        } else {
          try {
            const r = await otorga.fireNative(account, a.i);
            const hashes = [r.approve?.hash, r.release.hash].filter((h): h is string => !!h);
            emit({ action: "release", account, i: a.i, path: "native", ok: true, hashes });
          } catch (e) {
            if (e instanceof OtorgaError && e.code !== undefined && NOT_NOW.has(e.code)) throw e;
            // the account acting as itself is always available as a fallback
            const r = await otorga.fire(account, a.i);
            emit({ action: "release", account, i: a.i, path: "fire (native failed)", ok: true, hashes: [r.hash], error: fail(e).error });
          }
        }
      } catch (e) {
        emit({ action: a.kind, account, i: a.i, ...fail(e) });
      }
    }
  }
  return lines;
}
