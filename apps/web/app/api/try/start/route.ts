import { after } from "next/server";

import { SCENARIOS, type Scenario, recycle, start } from "@/lib/server/demo";
import { jsonError, jsonOk } from "@/lib/server/http";
import { demoPublic, loadDeal } from "@/lib/server/otorga";
import { allow, dailyCap, ipOf } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { scenario?: string };
    const scenario = body.scenario as Scenario;
    if (!SCENARIOS.includes(scenario)) return jsonOk({ error: "bad scenario" }, { status: 400 });
    const ip = ipOf(req);
    const lim = allow(`start:${ip}`, 6, 10 * 60_000);
    if (!lim.ok) return jsonOk({ error: "rate", message: `Too many demo deals from here. Try again in ${lim.retryIn}s.` }, { status: 429 });
    const cap = dailyCap();
    if (!cap.ok) return jsonOk({ error: "cap", message: `The demo ran ${cap.cap} deals today. It resets at 00:00 UTC.` }, { status: 429 });
    const parties = demoPublic();
    const r = await start(scenario);
    const deal = await loadDeal("testnet", r.account, true);
    after(() => recycle().catch(() => undefined));
    return jsonOk({ ...r, deal, parties });
  } catch (e) {
    return jsonError(e);
  }
}
