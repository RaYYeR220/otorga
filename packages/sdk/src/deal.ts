/** Deal terms and views, in SDK form (camelCase, bigint amounts with 7 decimals). */

/** `token`: pay the milestone amount as is. `local`: pay `amount` of `currency` at the live rate. */
export type Settlement = { kind: "token" } | { kind: "local"; currency: string; amount: bigint };

export interface MilestoneTerms {
  /** Escrow amount in the token (7 decimals). For local value, the buffer the client funds. */
  amount: bigint;
  /** Review window after submission; silence for this long counts as approval. */
  reviewSecs: number;
  /** Unix seconds; undelivered by then → refund. 0 = no deadline. */
  deadline: number;
  settlement: Settlement;
}

export interface DealTerms {
  title: string;
  client: string;
  provider: string;
  /** Escrow token (defaults to the network's USDC in `createDeal`). */
  token: string;
  milestones: MilestoneTerms[];
  arbiter: string;
  /** Reflector FX oracle (defaults to the network's in `createDeal`). */
  reflector: string;
}

export type DealTermsInput = Omit<DealTerms, "token" | "reflector" | "client"> &
  Partial<Pick<DealTerms, "token" | "reflector" | "client">>;

export interface Deal {
  account: string;
  referee: string;
  escrow: string;
}

/** An Otorga account address, or the full deal. */
export type DealRef = string | Deal;

export interface MilestoneState {
  submittedAt: number;
  approved: boolean;
  disputed: boolean;
  released: boolean;
  refunded: boolean;
}

export interface EscrowMilestone {
  amount: bigint;
  receiver: string;
  status: string;
  evidence: string;
  approved: boolean;
  disputed: boolean;
  released: boolean;
  resolved: boolean;
}

export type Action = "Release" | "Expire";

export interface DueAction {
  i: number;
  action: Action;
}

export interface DealView {
  deal: Deal;
  lineage: { Testnet: string } | "Mainnet";
  terms: DealTerms;
  termsHash: string;
  /** Token balance the escrow holds right now. */
  escrowBalance: bigint;
  milestones: { i: number; terms: MilestoneTerms; state: MilestoneState; escrow: EscrowMilestone }[];
}

// ---- contract (Spec native) form --------------------------------------------------------------

type NativeSettlement = { tag: "Token"; values?: undefined } | { tag: "Local"; values: [{ currency: string; amount: bigint }] };

export interface NativeTerms {
  title: string;
  client: string;
  provider: string;
  token: string;
  milestones: { amount: bigint; review_secs: bigint; deadline: bigint; settlement: NativeSettlement }[];
  arbiter: string;
  reflector: string;
}

export function termsToNative(t: DealTerms): NativeTerms {
  return {
    title: t.title,
    client: t.client,
    provider: t.provider,
    token: t.token,
    milestones: t.milestones.map((m) => ({
      amount: BigInt(m.amount),
      review_secs: BigInt(m.reviewSecs),
      deadline: BigInt(m.deadline),
      settlement:
        m.settlement.kind === "local"
          ? { tag: "Local", values: [{ currency: m.settlement.currency, amount: BigInt(m.settlement.amount) }] }
          : { tag: "Token" },
    })),
    arbiter: t.arbiter,
    reflector: t.reflector,
  };
}

export function termsFromNative(n: NativeTerms): DealTerms {
  return {
    title: n.title,
    client: n.client,
    provider: n.provider,
    token: n.token,
    milestones: n.milestones.map((m) => ({
      amount: BigInt(m.amount),
      reviewSecs: Number(m.review_secs),
      deadline: Number(m.deadline),
      settlement:
        m.settlement.tag === "Local"
          ? { kind: "local", currency: String(m.settlement.values[0].currency), amount: BigInt(m.settlement.values[0].amount) }
          : { kind: "token" },
    })),
    arbiter: n.arbiter,
    reflector: n.reflector,
  };
}

export function stateFromNative(s: {
  submitted_at: bigint | number;
  approved: boolean;
  disputed: boolean;
  released: boolean;
  refunded: boolean;
}): MilestoneState {
  return {
    submittedAt: Number(s.submitted_at),
    approved: s.approved,
    disputed: s.disputed,
    released: s.released,
    refunded: s.refunded,
  };
}

/** Closed for good: released, refunded or resolved by the referee. */
export function isClosed(m: { state: MilestoneState; escrow: EscrowMilestone }): boolean {
  return m.state.released || m.state.refunded || m.escrow.released || m.escrow.resolved;
}
