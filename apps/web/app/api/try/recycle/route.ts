import { recycle } from "@/lib/server/demo";
import { jsonError, jsonOk } from "@/lib/server/http";
import { allow, ipOf } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const lim = allow(`recycle:${ipOf(req)}`, 20, 10 * 60_000);
  if (!lim.ok) return jsonOk({ step: null });
  try {
    return jsonOk({ step: (await recycle()) ?? null });
  } catch (e) {
    return jsonError(e);
  }
}
