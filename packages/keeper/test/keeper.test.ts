import { Keypair, StrKey, xdr } from "@stellar/stellar-sdk";
import { type DealView, type DueAction, type Otorga, networks } from "@otorga/sdk";
import { describe, expect, it } from "vitest";

import { type LogLine, runCycle } from "../src/keeper.js";
import { LEDGERS_PER_DAY, isPending, planClauses, planTtl } from "../src/plan.js";

const c = (b: number) => StrKey.encodeContract(Buffer.alloc(32, b));
const g = () => Keypair.random().publicKey();
const NOW = 1_800_000_000;

/** A deal whose milestone 0 was submitted two hours ago with a one-hour review window. */
function pastWindow(local = false): DealView {
  const deal = { account: c(1), referee: c(2), escrow: c(3) };
  const ms = (i: number, submittedAt: number) => ({
    i,
    terms: {
      amount: 10_000_000n,
      reviewSecs: 3_600,
      deadline: 0,
      settlement: local && i === 0 ? ({ kind: "local", currency: "BRL", amount: 50_000_000n } as const) : ({ kind: "token" } as const),
    },
    state: { submittedAt, approved: false, disputed: false, released: false, refunded: false },
    escrow: { amount: 10_000_000n, receiver: g(), status: "pending", evidence: "", approved: false, disputed: false, released: false, resolved: false },
  });
  return {
    deal,
    lineage: { Testnet: g() },
    terms: { title: "t", client: g(), provider: g(), token: c(4), milestones: [], arbiter: g(), reflector: c(5) },
    termsHash: "00",
    escrowBalance: 20_000_000n,
    milestones: [ms(0, NOW - 7_200), ms(1, 0)],
  };
}

/** Just enough of an Otorga client for a dry run. */
function fakeOtorga(view: DealView, due: DueAction[], liveUntil: number, latest: number): Otorga {
  return {
    config: networks.testnet,
    deals: async () => [view.deal],
    getDeal: async () => view,
    due: async () => due,
    server: {
      getLedgerEntries: async (...keys: xdr.LedgerKey[]) => ({
        latestLedger: latest,
        entries: keys.map((key) => ({ key, liveUntilLedgerSeq: liveUntil })),
      }),
    },
  } as unknown as Otorga;
}

describe("planning", () => {
  it("a token milestone past its window → one native release", () => {
    const v = pastWindow();
    expect(planClauses(v, [{ i: 0, action: "Release" }])).toEqual([{ kind: "release", deal: v.deal, i: 0, path: "native" }]);
  });

  it("local value releases through fire (settlement)", () => {
    const v = pastWindow(true);
    expect(planClauses(v, [{ i: 0, action: "Release" }])[0]).toMatchObject({ path: "fire" });
  });

  it("never releases a disputed or closed milestone", () => {
    const v = pastWindow();
    v.milestones[0].escrow.disputed = true;
    expect(planClauses(v, [{ i: 0, action: "Release" }])).toEqual([]);
    v.milestones[0].escrow.disputed = false;
    v.milestones[0].state.released = true;
    expect(planClauses(v, [{ i: 0, action: "Release" }])).toEqual([]);
  });

  it("expires undelivered milestones", () => {
    const v = pastWindow();
    expect(planClauses(v, [{ i: 1, action: "Expire" }])).toEqual([{ kind: "expire", deal: v.deal, i: 1 }]);
  });

  it("waits for funds before firing anything", () => {
    const v = pastWindow();
    v.escrowBalance = 0n;
    expect(planClauses(v, [{ i: 0, action: "Release" }, { i: 1, action: "Expire" }])).toEqual([]);
  });

  it("a deal with every milestone closed needs no keeper", () => {
    const v = pastWindow();
    for (const m of v.milestones) m.escrow.resolved = true;
    expect(isPending(v)).toBe(false);
  });

  it("restores archived entries, extends the ones about to expire", () => {
    const e = (label: string, liveUntil?: number) => ({ label, key: label, liveUntil });
    const plan = planTtl([e("archived", 99), e("soon", 150), e("fine", 100 + 40 * LEDGERS_PER_DAY), e("absent")], 100, 30 * LEDGERS_PER_DAY);
    expect(plan.restore.map((x) => x.label)).toEqual(["archived"]);
    expect(plan.extend.map((x) => x.label)).toEqual(["soon", "archived"]);
  });
});

describe("dry run", () => {
  it("sweeps a closed deal that still holds funds", async () => {
    const v = pastWindow();
    for (const m of v.milestones) m.escrow.released = true;
    v.escrowBalance = 5_000_000n;
    const lines: LogLine[] = [];
    await runCycle({ otorga: fakeOtorga(v, [], 2_000_000_000, 1_000_000), dryRun: true, log: (l) => lines.push(l) });
    expect(lines).toEqual([expect.objectContaining({ action: "sweep", account: v.deal.account, dryRun: true })]);
  });

  it("a deal past its window plans exactly one Release and nothing else", async () => {
    const v = pastWindow();
    const latest = 1_000_000;
    const lines: LogLine[] = [];
    await runCycle({
      otorga: fakeOtorga(v, [{ i: 0, action: "Release" }], latest + 60 * LEDGERS_PER_DAY, latest),
      dryRun: true,
      now: NOW,
      log: (l) => lines.push(l),
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ action: "release", account: v.deal.account, i: 0, path: "native", ok: true, dryRun: true });
  });

  it("plans a TTL extension when the deal's entries are about to expire", async () => {
    const v = pastWindow();
    const latest = 1_000_000;
    const lines: LogLine[] = [];
    await runCycle({ otorga: fakeOtorga(v, [], latest + LEDGERS_PER_DAY, latest), dryRun: true, log: (l) => lines.push(l) });
    const extends_ = lines.filter((l) => l.action === "extend");
    expect(extends_).toHaveLength(2); // shared wasm code, then the deal
    expect(extends_[1].labels).toContain("escrow.balance");
    expect(extends_[1].labels).toContain("escrow.instance");
  });
});
