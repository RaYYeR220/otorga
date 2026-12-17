import { ACTIONS, type Action, act, failedStep } from "@/lib/server/demo";
import { isAccount, jsonError, jsonOk } from "@/lib/server/http";
import { demo, loadDeal } from "@/lib/server/otorga";
import { allow, ipOf } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { account?: string; action?: string; split?: "provider" | "half" | "client" };
  const action = body.action as Action;
  if (!isAccount(body.account) || !ACTIONS.includes(action)) return jsonOk({ error: "bad request" }, { status: 400 });
  const lim = allow(`act:${ipOf(req)}`, 40, 10 * 60_000);
  if (!lim.ok) return jsonOk({ error: "rate", message: `Slow down a little: try again in ${lim.retryIn}s.` }, { status: 429 });
  try {
    const r = await act(body.account, action, { split: body.split });
    const deal = await loadDeal("testnet", body.account, true);
    return jsonOk({ ...r, deal });
  } catch (e) {
    try {
      const step = failedStep(action, e);
      if (step.hash) step.link = demo().keeper.txLink(step.hash);
      if (step.code !== undefined) {
        const deal = await loadDeal("testnet", body.account, true);
        return jsonOk({ steps: [step], closed: false, deal });
      }
    } catch {
      /* fall through */
    }
    return jsonError(e);
  }
}
