/** JSON shapes shared by the API routes and the pages (amounts are 7-decimal strings). */
import type { Net } from "./data";

export type SettlementJson = { kind: "token" } | { kind: "local"; currency: string; amount: string };

export interface MilestoneJson {
  i: number;
  amount: string;
  reviewSecs: number;
  deadline: number;
  settlement: SettlementJson;
  state: { submittedAt: number; approved: boolean; disputed: boolean; released: boolean; refunded: boolean };
  escrow: {
    amount: string;
    receiver: string;
    status: string;
    evidence: string;
    approved: boolean;
    disputed: boolean;
    released: boolean;
    resolved: boolean;
  };
}

export interface DealJson {
  network: Net;
  explorer: string;
  account: string;
  escrow: string;
  referee: string;
  lineage: { Testnet: string } | "Mainnet";
  title: string;
  client: string;
  provider: string;
  arbiter: string;
  token: string;
  reflector: string;
  termsHash: string;
  escrowBalance: string;
  milestones: MilestoneJson[];
  due: { i: number; action: "Release" | "Expire" }[];
  /** Server clock, unix seconds. */
  now: number;
}

/** One thing the demo did on chain, in a form the page can say in plain words. */
export interface Step {
  /** Message key: `created`, `funded`, `delivered`, `native.approve`… */
  key: string;
  ok: boolean;
  hash?: string;
  link?: string;
  /** Contract error code when refused (105 WindowOpen…). */
  code?: number;
  reason?: string;
  /** Who sent it: client, provider, arbiter, keeper. */
  by?: string;
  /** Values for the sentence (amounts as 7-decimal strings). */
  data?: Record<string, string | number | boolean>;
  /** Token movements in this transaction. */
  transfers?: { from: string; to: string; amount: string }[];
  at: number;
}

export interface QuoteJson {
  currency: string;
  amount: string;
  usdc: string;
  price: string;
  decimals: number;
  timestamp: number;
  stale: boolean;
}

export interface DealEvent {
  id: string;
  ledger: number;
  at: string;
  txHash: string;
  contract: string;
  /** `account`, `referee`, `escrow` or `factory`. */
  source: string;
  name: string;
  topics: string[];
  data: unknown;
}
