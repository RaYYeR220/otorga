import { isNet, liveNetworks } from "@/lib/data";
import { isAccount, jsonOk } from "@/lib/server/http";
import { loadDeal } from "@/lib/server/otorga";

export const runtime = "nodejs";

export async function GET(req: Request, ctx: { params: Promise<{ account: string }> }) {
  const { account } = await ctx.params;
  const net = new URL(req.url).searchParams.get("network") ?? "testnet";
  if (!isAccount(account) || !isNet(net) || !liveNetworks.includes(net)) return jsonOk({ error: "bad request" }, { status: 400 });
  try {
    return jsonOk(await loadDeal(net, account));
  } catch (e) {
    return jsonOk({ error: "not found", message: e instanceof Error ? e.message.slice(0, 300) : String(e) }, { status: 404 });
  }
}
