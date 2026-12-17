import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type DealTermsInput, type MilestoneTerms, Otorga, OtorgaError } from "@otorga/sdk";
import { z } from "zod";

const VERSION = "0.1.0";

/** "12.5" → 125000000 (7 decimals). */
export function toUnits(v: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(v.trim());
  if (!m) throw new OtorgaError(`not an amount with up to 7 decimals: ${v}`);
  return BigInt(m[1]) * 10_000_000n + BigInt((m[2] ?? "").padEnd(7, "0"));
}

export function fromUnits(v: bigint): string {
  const s = v.toString().padStart(8, "0");
  return `${s.slice(0, -7)}.${s.slice(-7)}`.replace(/\.?0+$/, "");
}

const text = (v: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x), 2) }],
});
const failure = (e: unknown) => ({
  isError: true,
  content: [{ type: "text" as const, text: e instanceof Error ? e.message : String(e) }],
});

async function run<T>(f: () => Promise<T>) {
  try {
    return text(await f());
  } catch (e) {
    return failure(e);
  }
}

const account = z.string().regex(/^C[A-Z2-7]{55}$/).describe("Otorga account address (C…)");
const gAddress = z.string().regex(/^G[A-Z2-7]{55}$/);

/**
 * Otorga tools for agents. `otorga` decides the network; tools that send transactions need it to
 * have a signer.
 */
export function createServer(otorga: Otorga): McpServer {
  const server = new McpServer({ name: "otorga", version: VERSION });
  const needSigner = () => {
    if (!otorga.signer) throw new OtorgaError("this tool sends a transaction: set OTORGA_SECRET for the MCP server");
  };

  server.registerTool(
    "otorga_quote_local",
    {
      title: "Quote local value",
      description:
        "What an amount in a local currency or gold (BRL, ARS, MXN, XAU on testnet; TRY, CLP, COP, PEN, PHP… on mainnet) is worth in USDC at the live Reflector rate — the rate an Otorga local-value milestone settles at.",
      inputSchema: {
        currency: z.string().min(3).max(9).describe("Reflector FX symbol, e.g. BRL"),
        amount: z.string().describe("Local amount, decimal, e.g. 100 or 99.95"),
      },
    },
    ({ currency, amount }) =>
      run(async () => {
        const q = await otorga.quoteLocal(currency.toUpperCase(), toUnits(amount));
        return { ...q, usdcDecimal: fromUnits(q.usdc), network: otorga.config.network };
      }),
  );

  server.registerTool(
    "otorga_get_deal",
    {
      title: "Read a deal",
      description: "Terms, per-milestone clause state (submitted, disputed, released, refunded) and the Trustless Work escrow's own flags and balance.",
      inputSchema: { account },
    },
    ({ account }) => run(() => otorga.getDeal(account)),
  );

  server.registerTool(
    "otorga_due",
    {
      title: "Due clauses",
      description: "Which clauses anyone may fire on this deal now: Release (review window passed in silence) or Expire (deadline passed undelivered).",
      inputSchema: { account, now: z.number().int().optional().describe("Unix seconds (default: now)") },
    },
    ({ account, now }) => run(() => otorga.due(account, now)),
  );

  server.registerTool(
    "otorga_fire",
    {
      title: "Fire a due clause",
      description:
        "Release a milestone whose review window passed in silence, or refund one whose deadline passed. Token milestones release through Trustless Work directly with the account's Proof::Rule; local value settles through the account.",
      inputSchema: {
        account,
        i: z.number().int().min(0).describe("Milestone index"),
      },
    },
    ({ account, i }) =>
      run(async () => {
        needSigner();
        const [view, due] = await Promise.all([otorga.getDeal(account), otorga.due(account)]);
        const d = due.find((x) => x.i === i);
        if (!d) throw new OtorgaError(`milestone ${i} has no due clause right now`);
        if (d.action === "Expire") return { action: "expire", ...(await otorga.expire(account, i)) };
        if (view.milestones[i].terms.settlement.kind === "local") return { action: "release", path: "fire", ...(await otorga.fire(account, i)) };
        const r = await otorga.fireNative(account, i);
        return { action: "release", path: "native", approve: r.approve?.link, release: r.release.link };
      }),
  );

  server.registerTool(
    "otorga_create_deal",
    {
      title: "Create a deal",
      description:
        "Create a Trustless Work escrow with an Otorga account and referee in one transaction (the server's signer is the creator and, unless set, the client). Optionally fund it.",
      inputSchema: {
        title: z.string().min(1),
        provider: gAddress.describe("Who gets paid"),
        arbiter: gAddress.describe("Who rules on disputes"),
        client: gAddress.optional().describe("Who pays and gets refunds (default: the signer)"),
        milestones: z
          .array(
            z.object({
              amount: z.string().describe("USDC held for the milestone, decimal"),
              review_hours: z.number().positive().describe("Silence for this long after delivery = approval"),
              deadline: z.number().int().optional().describe("Unix seconds; undelivered by then → refund"),
              local_currency: z.string().optional().describe("Pay an exact local amount instead, e.g. BRL"),
              local_amount: z.string().optional().describe("The local amount, decimal"),
            }),
          )
          .min(1)
          .max(50),
        fund: z.boolean().optional().describe("Fund the escrow with the total right away"),
      },
    },
    (args) =>
      run(async () => {
        needSigner();
        const milestones: MilestoneTerms[] = args.milestones.map((m) => ({
          amount: toUnits(m.amount),
          reviewSecs: Math.round(m.review_hours * 3600),
          deadline: m.deadline ?? 0,
          settlement:
            m.local_currency && m.local_amount
              ? { kind: "local", currency: m.local_currency.toUpperCase(), amount: toUnits(m.local_amount) }
              : { kind: "token" },
        }));
        const terms: DealTermsInput = { title: args.title, provider: args.provider, arbiter: args.arbiter, client: args.client, milestones };
        const deal = await otorga.createDeal(terms);
        const funded = args.fund ? await otorga.fund(deal, milestones.reduce((s, m) => s + m.amount, 0n)) : undefined;
        return { account: deal.account, referee: deal.referee, escrow: deal.escrow, created: deal.link, funded: funded?.link };
      }),
  );

  return server;
}
