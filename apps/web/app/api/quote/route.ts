import { isNet, liveNetworks } from "@/lib/data";
import { toUnits } from "@/lib/format";
import { jsonOk } from "@/lib/server/http";
import { reader } from "@/lib/server/otorga";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const net = q.get("network") ?? "testnet";
  const currency = (q.get("currency") ?? "").toUpperCase();
  if (!isNet(net) || !liveNetworks.includes(net) || !/^[A-Z]{3}$/.test(currency)) return jsonOk({ error: "bad request" }, { status: 400 });
  try {
    const r = await reader(net).quoteLocal(currency, toUnits(q.get("amount") ?? "1"));
    return jsonOk({ ...r, amount: r.amount.toString(), usdc: r.usdc.toString(), price: r.price.toString() });
  } catch (e) {
    return jsonOk({ error: "no price", message: e instanceof Error ? e.message : String(e) }, { status: 404 });
  }
}
