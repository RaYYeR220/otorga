/**
 * The /try demo: real testnet deals between three server keys (client, provider, arbiter) and a
 * keeper that holds no role. Every action returns the transactions it sent.
 */
import { type DealTermsInput, type Otorga, OtorgaError, twArgs } from "@otorga/sdk";

import type { Step } from "../types";
import { type TxEvent, otorgaEvent, payUsdc, refuseDirect, refuseNative, tokenBalance, transfers, txEvents } from "./chain";
import { type Role, demo, demoPublic, loadDeal } from "./otorga";
import { serial } from "./queue";

export type Scenario = "quiet" | "pesos" | "never";
export const SCENARIOS: Scenario[] = ["quiet", "pesos", "never"];

export type Action = "deliver" | "approve" | "object" | "rule" | "fire" | "early";
export const ACTIONS: Action[] = ["deliver", "approve", "object", "rule", "fire", "early"];

export const REVIEW_SECS = 60;
/** Every demo milestone carries a deadline, so a run nobody finishes refunds the client. */
export const ABANDON_SECS = 600;
const LEDGER_SLACK = 7;
export const DEADLINE_SECS = 90;
const TOKEN_AMOUNT = 1_0000000n; // 1 USDC
const LOCAL = { currency: "MXN", amount: 20_0000000n }; // MX$20.00

const TITLES: Record<Scenario, string> = {
  quiet: "Online menu in ES/EN/TR — café in Valparaíso ↔ developer in İzmir (Example deal)",
  pesos: "Menu translation priced in Mexican pesos — taquería in Oaxaca ↔ translator in İzmir (Example deal)",
  never: "Booking page due in 90 seconds — café in Valparaíso ↔ developer in Bogotá (Example deal)",
};

const now = () => Math.floor(Date.now() / 1000);

function step(key: string, by: Role, r: { hash: string; link: string }, extra: Partial<Step> = {}): Step {
  return { key, ok: true, by, hash: r.hash, link: r.link, at: now(), ...extra };
}

async function send<T>(role: Role, fn: (o: Otorga) => Promise<T>): Promise<T> {
  const o = demo()[role];
  return serial(o.signer!.publicKey, () => fn(o));
}

async function moved(o: Otorga, hash: string): Promise<{ events: TxEvent[]; transfers: Step["transfers"] }> {
  const events = await txEvents(o, hash);
  return { events, transfers: transfers(events, o.config.usdc.contract) };
}

export class DemoError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

/** Create and fund a deal for `scenario`. */
export async function start(scenario: Scenario): Promise<{ account: string; steps: Step[]; quote?: Step["data"] }> {
  const parties = demoPublic();
  const client = demo().client;
  let quote: Step["data"] | undefined;
  let milestone: DealTermsInput["milestones"][number];
  if (scenario === "pesos") {
    const q = await client.quoteLocal(LOCAL.currency, LOCAL.amount);
    if (q.stale) throw new DemoError(`The Reflector ${LOCAL.currency} price on testnet is stale right now; the contract would refuse it. Try again in a few minutes.`, 503);
    // the buffer covers the reais at today's rate with room for the rate to move
    const buffer = q.usdc * 2n > 1_5000000n ? q.usdc * 2n : 1_5000000n;
    milestone = { amount: buffer, reviewSecs: REVIEW_SECS, deadline: 0, settlement: { kind: "local", currency: LOCAL.currency, amount: LOCAL.amount } };
    quote = { currency: LOCAL.currency, amount: LOCAL.amount.toString(), usdc: q.usdc.toString(), price: q.price.toString(), decimals: q.decimals, timestamp: q.timestamp };
  } else {
    milestone = { amount: TOKEN_AMOUNT, reviewSecs: REVIEW_SECS, deadline: 0, settlement: { kind: "token" } };
  }

  const steps: Step[] = [];
  const deal = await send("client", async (o) => {
    milestone.deadline = now() + (scenario === "never" ? DEADLINE_SECS : ABANDON_SECS);
    return o.createDeal({ title: TITLES[scenario], provider: parties.provider, arbiter: parties.arbiter, milestones: [milestone] });
  });
  steps.push(step("created", "client", deal, { data: { escrow: deal.escrow, account: deal.account, referee: deal.referee } }));
  const funded = await send("client", (o) => o.fund(deal, milestone.amount));
  steps.push(step("funded", "client", funded, { data: { amount: milestone.amount.toString() }, transfers: (await moved(client, funded.hash)).transfers }));
  return { account: deal.account, steps, quote };
}

const checked = new Set<string>();

/** Only deals between the demo keys can be driven from the demo. */
async function demoDeal(account: string) {
  const d = await loadDeal("testnet", account, true);
  if (!checked.has(account)) {
    const p = demoPublic();
    if (d.client !== p.client || d.provider !== p.provider || d.arbiter !== p.arbiter) throw new DemoError("not a demo deal", 403);
    checked.add(account);
  }
  return d;
}

function refusal(key: string, by: Role, r: { code?: number; hash?: string; simError?: string }, link: (h: string) => string): Step {
  const reason = r.code !== undefined ? (new OtorgaError("", { code: r.code }).reason ?? `#${r.code}`) : undefined;
  return { key, ok: false, by, code: r.code, reason, hash: r.hash, link: r.hash ? link(r.hash) : undefined, at: now() };
}

/** Provider's USDC goes back to the client so the demo pool does not drain. */
export async function recycle(): Promise<Step | undefined> {
  const p = demoPublic();
  return send("provider", async (o) => {
    const bal = await tokenBalance(o, o.config.usdc.contract, p.provider);
    if (bal <= 0n) return undefined;
    const hash = await payUsdc(o, p.client, bal);
    return { key: "recycled", ok: true, by: "provider", hash, link: o.txLink(hash), data: { amount: bal.toString() }, at: now() } satisfies Step;
  });
}

export async function act(account: string, action: Action, opts: { split?: "provider" | "half" | "client" } = {}): Promise<{ steps: Step[]; closed: boolean }> {
  const d = await demoDeal(account);
  const m = d.milestones[0];
  const i = 0;
  const local = m.settlement.kind === "local";
  const keeper = demo().keeper;
  const steps: Step[] = [];
  let closed = false;

  switch (action) {
    case "deliver": {
      const r = await send("provider", (o) => o.submit(account, i, `ipfs://otorga-demo/${account.slice(0, 8)}/m${i}`));
      steps.push(step("delivered", "provider", r, { data: { review: m.reviewSecs } }));
      break;
    }
    case "approve": {
      const r = await send("client", (o) => o.approve(account, i));
      const mv = await moved(keeper, r.hash);
      steps.push(step("approved", "client", r, { transfers: mv.transfers, data: otorgaEvent(mv.events, "released") ?? {} }));
      closed = true;
      break;
    }
    case "object": {
      const r = await send("client", (o) => o.dispute(account, i, "Not what we agreed"));
      steps.push(step("objected", "client", r, { data: { arbiter: d.arbiter } }));
      break;
    }
    case "rule": {
      const amount = BigInt(m.escrow.amount);
      const toProvider = opts.split === "provider" ? amount : opts.split === "client" ? 0n : amount / 2n;
      const r = await send("arbiter", (o) => o.rule(account, i, toProvider));
      const mv = await moved(keeper, r.hash);
      steps.push(step("ruled", "arbiter", r, { transfers: mv.transfers, data: otorgaEvent(mv.events, "ruled") ?? { to_provider: toProvider.toString() } }));
      closed = true;
      break;
    }
    case "fire": {
      // the contract reads the ledger's clock, which closes every ~5 s: let it pass the boundary
      const boundary = m.state.submittedAt ? m.state.submittedAt + m.reviewSecs : m.deadline;
      const wait = boundary ? boundary + LEDGER_SLACK - now() : 0;
      if (wait > 0 && wait <= 15) await new Promise((r) => setTimeout(r, wait * 1000));
      if (m.deadline && !m.state.submittedAt) {
        // deadline clause: Trustless Work's own dispute_milestone, authorized by the account's
        // Proof::Rule, then expire() has the referee refund the client
        const disputed = await send("keeper", async (o) => {
          try {
            return await o.native(d.escrow, account, "dispute_milestone", twArgs.dispute(i, account));
          } catch (e) {
            if (e instanceof OtorgaError && e.code !== undefined) throw e;
            return undefined; // expire() opens the dispute itself
          }
        });
        if (disputed) steps.push(step("native.dispute", "keeper", disputed));
        const r = await send("keeper", (o) => o.expire(account, i));
        const mv = await moved(keeper, r.hash);
        steps.push(step("expired", "keeper", r, { transfers: mv.transfers, data: otorgaEvent(mv.events, "expired") ?? {} }));
      } else if (local) {
        const s = m.settlement as { currency: string; amount: string };
        const q = await keeper.quoteLocal(s.currency, BigInt(s.amount));
        const r = await send("keeper", (o) => o.fire(account, i));
        const mv = await moved(keeper, r.hash);
        steps.push(
          step("fired.local", "keeper", r, {
            transfers: mv.transfers,
            data: {
              ...(otorgaEvent(mv.events, "released") ?? {}),
              currency: q.currency,
              local: q.amount.toString(),
              price: q.price.toString(),
              decimals: q.decimals,
              timestamp: q.timestamp,
            },
          }),
        );
      } else {
        const r = await send("keeper", (o) => o.fireNative(account, i));
        if (r.approve) steps.push(step("native.approve", "keeper", r.approve));
        const mv = await moved(keeper, r.release.hash);
        steps.push(step("native.release", "keeper", r.release, { transfers: mv.transfers }));
      }
      closed = true;
      break;
    }
    case "early": {
      const link = (h: string) => keeper.txLink(h);
      if (m.deadline && !m.state.submittedAt) {
        const r = await send("keeper", (o) => refuseDirect(o, account, d.escrow, "expire", i));
        if (!r.refused) throw new DemoError("The deadline has passed: it is no longer early.", 409);
        steps.push(refusal("early.expire", "keeper", r, link));
      } else if (local) {
        const r = await send("keeper", (o) => refuseDirect(o, account, d.escrow, "fire", i));
        if (!r.refused) throw new DemoError("The review window has passed: it is no longer early.", 409);
        steps.push(refusal("early.fire", "keeper", r, link));
      } else {
        const r = await send("keeper", (o) => refuseNative(o, d.escrow, account, "approve_milestone", twArgs.approve(i, account), i));
        if (!r.refused) throw new DemoError("The review window has passed: it is no longer early.", 409);
        steps.push(refusal("early.native", "keeper", r, link));
      }
      break;
    }
  }
  return { steps, closed };
}

/** A failed action as a step the page can show (the contract's own error when there is one). */
export function failedStep(action: Action, e: unknown): Step {
  const code = e instanceof OtorgaError ? e.code : undefined;
  return {
    key: `failed.${action}`,
    ok: false,
    code,
    reason: e instanceof OtorgaError ? e.reason : undefined,
    hash: e instanceof OtorgaError ? e.hash : undefined,
    data: { message: e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300) },
    at: now(),
  };
}

/**
 * The public keeper: fire whatever clause is due on any Otorga deal on testnet. Anyone may; the
 * keeper key holds no role and only pays the fee.
 */
export async function keeperFire(account: string): Promise<Step[]> {
  const d = await loadDeal("testnet", account, true);
  if (!d.due.length) throw new DemoError("Nothing is due on this deal right now.", 409);
  const keeper = demo().keeper;
  const steps: Step[] = [];
  for (const { i, action } of d.due) {
    const m = d.milestones[i];
    if (action === "Expire") {
      const r = await send("keeper", (o) => o.expire(account, i));
      const mv = await moved(keeper, r.hash);
      steps.push(step("expired", "keeper", r, { transfers: mv.transfers, data: { i, ...(otorgaEvent(mv.events, "expired") ?? {}) } }));
    } else if (m.settlement.kind === "local") {
      const r = await send("keeper", (o) => o.fire(account, i));
      const mv = await moved(keeper, r.hash);
      steps.push(step("fired.local", "keeper", r, { transfers: mv.transfers, data: { i, ...(otorgaEvent(mv.events, "released") ?? {}) } }));
    } else {
      const r = await send("keeper", (o) => o.fireNative(account, i));
      if (r.approve) steps.push(step("native.approve", "keeper", r.approve, { data: { i } }));
      const mv = await moved(keeper, r.release.hash);
      steps.push(step("native.release", "keeper", r.release, { transfers: mv.transfers, data: { i } }));
    }
  }
  return steps;
}
