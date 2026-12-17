/** What the repo knows at build time: deployments, recorded runs, census, test counts. */
import raw from "@/.site/data.json";

export type Net = "testnet" | "mainnet";

export interface Deployment {
  network: Net;
  passphrase: string;
  rpc: string;
  explorer: string;
  deployedAt?: string;
  deployer?: string;
  factory: string;
  wasm: Record<string, string>;
  lineage: { Testnet: string } | "Mainnet";
  usdc: { contract: string; issuer: string };
  reflectorFx: string;
}

export interface RunStep {
  step: string;
  ok: boolean;
  hash?: string | null;
  link?: string | null;
  expected?: string;
  error?: string;
  [extra: string]: unknown;
}

export interface Run {
  network?: string;
  ranAt?: string;
  factory?: string;
  deal?: { account: string; escrow: string; referee: string };
  parties?: Record<string, string>;
  steps: RunStep[];
}

export interface CensusRow {
  contract: string;
  version?: string;
  days?: number;
  held?: string;
  amount?: string;
  testLike: boolean;
}

// The census schema belongs to another part of the repo: every field is read defensively.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CensusTotals = Record<string, any>;

interface SiteData {
  builtAt: string;
  networks: Partial<Record<Net, { deployment: Deployment; runs: Record<string, unknown> }>>;
  census: { totals: CensusTotals; stalled: CensusRow[] } | null;
  tests: { contracts: Record<string, number>; packages: Record<string, number> };
  verify: boolean;
}

export const site = raw as unknown as SiteData;

export const REPO = "https://github.com/RaYYeR220/otorga";

/** Networks with a deployment file, testnet first. Mainnet appears only once deployments/mainnet.json exists. */
export const liveNetworks: Net[] = (["testnet", "mainnet"] as const).filter((n) => !!site.networks[n]);

export function deployment(net: Net): Deployment | undefined {
  return site.networks[net]?.deployment;
}

export function isNet(v: unknown): v is Net {
  return v === "testnet" || v === "mainnet";
}

/** Every recorded run of a network, whatever key the runs file files it under. */
export function runsOf(net: Net): { kind: string; run: Run }[] {
  const file = site.networks[net]?.runs ?? {};
  const out: { kind: string; run: Run }[] = [];
  for (const [kind, v] of Object.entries(file)) {
    const list = Array.isArray(v) ? v : [v];
    for (const run of list) {
      if (run && typeof run === "object" && Array.isArray((run as Run).steps)) out.push({ kind, run: run as Run });
    }
  }
  return out;
}

export type ClausePath = "setup" | "review" | "deadline" | "local" | "refusal";

/** Which clause path a recorded step belongs to, from its label. */
export function clauseOf(s: RunStep): ClausePath {
  const t = s.step.toLowerCase();
  if (s.expected === "refused" || t.includes("refused")) return "refusal";
  if (t.includes("local value") || t.includes("reflector")) return "local";
  if (t.includes("deadline") || t.includes("expire") || t.includes("dispute_milestone")) return "deadline";
  if (t.includes("approve_milestone") || t.includes("release_milestone_funds") || t.includes("review")) return "review";
  return "setup";
}

export function proofCounts(net: Net) {
  const runs = runsOf(net);
  const steps = runs.flatMap((r) => r.run.steps);
  return {
    runs: runs.length,
    deals: new Set(runs.map((r) => r.run.deal?.account).filter(Boolean)).size,
    txs: steps.filter((s) => s.hash).length,
    refusals: steps.filter((s) => clauseOf(s) === "refusal").length,
    clauses: (["review", "deadline", "local"] as const).filter((c) => steps.some((s) => s.ok && clauseOf(s) === c)).length,
  };
}

/** Recorded steps that touched one deal, for its history. */
export function recordedFor(account: string): { net: Net; ranAt?: string; steps: RunStep[] }[] {
  const out: { net: Net; ranAt?: string; steps: RunStep[] }[] = [];
  for (const net of liveNetworks) {
    for (const { run } of runsOf(net)) {
      if (run.deal?.account === account) out.push({ net, ranAt: run.ranAt, steps: run.steps });
    }
  }
  return out;
}

export function testCounts() {
  const c = Object.values(site.tests.contracts).reduce((a, b) => a + b, 0);
  const p = Object.values(site.tests.packages).reduce((a, b) => a + b, 0);
  return { contracts: c, packages: p, total: c + p };
}
