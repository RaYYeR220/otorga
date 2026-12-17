import type { DealJson, MilestoneJson } from "./types";

export type MState = "unfunded" | "waiting" | "review" | "silent" | "overdue" | "disputed" | "released" | "refunded" | "resolved";

export interface Clock {
  kind: "review" | "deadline";
  end: number;
  /** Length of the clock in seconds when known (0 for deadlines). */
  total: number;
}

export function isClosed(m: MilestoneJson): boolean {
  return m.state.released || m.state.refunded || m.escrow.released || m.escrow.resolved;
}

export function unfunded(d: DealJson): boolean {
  return BigInt(d.escrowBalance) === 0n && !d.milestones.some(isClosed);
}

/** Where milestone `m` stands at `now`, and the clause clock that runs on it. */
export function milestoneState(d: DealJson, m: MilestoneJson, now: number): { state: MState; clock?: Clock } {
  if (m.state.released || m.escrow.released) return { state: "released" };
  if (m.state.refunded) return { state: "refunded" };
  if (m.escrow.resolved) return { state: "resolved" };
  if (m.state.disputed) return { state: "disputed" };
  if (m.state.submittedAt > 0) {
    const end = m.state.submittedAt + m.reviewSecs;
    if (m.escrow.disputed) return { state: "disputed" };
    return { state: now < end ? "review" : "silent", clock: { kind: "review", end, total: m.reviewSecs } };
  }
  if (unfunded(d)) return { state: "unfunded" };
  if (m.deadline > 0) {
    const clock: Clock = { kind: "deadline", end: m.deadline, total: 0 };
    return { state: now < m.deadline ? "waiting" : "overdue", clock };
  }
  return { state: "waiting" };
}

export const TONE: Record<MState, string | undefined> = {
  unfunded: undefined,
  waiting: undefined,
  review: "accent",
  silent: "ok",
  overdue: "warn",
  disputed: "warn",
  released: "ok",
  refunded: undefined,
  resolved: undefined,
};
