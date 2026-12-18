import { failedStep, keeperFire } from "@/lib/server/demo";
import { isAccount, jsonError, jsonOk } from "@/lib/server/http";
import { loadDeal } from "@/lib/server/otorga";
import { allow, ipOf } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Anyone can make the keeper fire a due clause on a testnet deal. */
export async function POST(req: Request) {
  const { account } = (await req.json().catch(() => ({}))) as { account?: string };
  if (!isAccount(account)) return jsonOk({ error: "bad request" }, { status: 400 });
  const lim = allow(`fire:${ipOf(req)}`, 10, 10 * 60_000);
  if (!lim.ok) return jsonOk({ error: "rate", message: `Try again in ${lim.retryIn}s.` }, { status: 429 });
  try {
    const steps = await keeperFire(account);
    return jsonOk({ steps, deal: await loadDeal("testnet", account, true) });
  } catch (e) {
    const step = failedStep("fire", e);
    if (step.code !== undefined) return jsonOk({ steps: [step], deal: await loadDeal("testnet", account, true) });
    return jsonError(e);
  }
}
