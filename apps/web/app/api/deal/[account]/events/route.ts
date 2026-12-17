import { isNet, liveNetworks } from "@/lib/data";
import { dealEvents } from "@/lib/server/events";
import { isAccount, jsonError, jsonOk } from "@/lib/server/http";
import { reader } from "@/lib/server/otorga";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: Request, ctx: { params: Promise<{ account: string }> }) {
  const { account } = await ctx.params;
  const net = new URL(req.url).searchParams.get("network") ?? "testnet";
  if (!isAccount(account) || !isNet(net) || !liveNetworks.includes(net)) return jsonOk({ error: "bad request" }, { status: 400 });
  try {
    const deal = await reader(net).resolve(account);
    return jsonOk(await dealEvents(net, deal));
  } catch (e) {
    return jsonError(e);
  }
}
