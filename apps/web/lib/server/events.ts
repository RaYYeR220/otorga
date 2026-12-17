import { scValToNative } from "@stellar/stellar-sdk";

import type { Net } from "../data";
import type { DealEvent } from "../types";
import { reader } from "./otorga";

const str = (v: unknown): string => {
  if (typeof v === "string") return v;
  if (typeof v === "bigint" || typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Uint8Array) return Buffer.from(v).toString("hex");
  try {
    return JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x instanceof Uint8Array ? Buffer.from(x).toString("hex") : x));
  } catch {
    return String(v);
  }
};

function plain(v: unknown): unknown {
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Uint8Array) return Buffer.from(v).toString("hex");
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
}

/** Trustless Work events carry the whole escrow: keep small payloads only. */
function compact(v: unknown): unknown {
  const text = JSON.stringify(v);
  return text && text.length > 240 ? null : v;
}

/** Contract events of a deal's account, referee and escrow, oldest first, within the RPC's retention. */
export async function dealEvents(net: Net, deal: { account: string; escrow: string; referee: string }): Promise<{ events: DealEvent[]; from: number; to: number }> {
  const o = reader(net);
  const health = await o.server.getHealth();
  const startLedger = health.oldestLedger + 1;
  const source: Record<string, string> = { [deal.account]: "account", [deal.referee]: "referee", [deal.escrow]: "escrow" };
  const events: DealEvent[] = [];
  const filters = [{ type: "contract" as const, contractIds: Object.keys(source) }];
  // the RPC scans a bounded range per call: follow the cursor to the latest ledger
  let res = await o.server.getEvents({ filters, startLedger, limit: 1000 });
  for (let page = 0; page < 60; page++) {
    for (const e of res.events) {
      const contract = e.contractId?.toString() ?? "";
      const topics = e.topic.map((t) => str(scValToNative(t)));
      const name = topics[0] === "otorga" ? topics[1] : topics.filter((t) => !/^[GC][A-Z2-7]{55}$/.test(t)).slice(0, 2).join(" · ");
      events.push({
        id: e.id,
        ledger: e.ledger,
        at: e.ledgerClosedAt,
        txHash: e.txHash,
        contract,
        source: source[contract] ?? "other",
        name,
        topics,
        data: compact(plain(scValToNative(e.value))),
      });
    }
    const reached = Number(BigInt(res.cursor.split("-")[0] || "0") >> 32n);
    if (!res.cursor || reached >= res.latestLedger - 1) break;
    res = await o.server.getEvents({ filters, cursor: res.cursor, limit: 1000 });
  }
  return { events, from: startLedger, to: health.latestLedger };
}
