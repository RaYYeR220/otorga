import { NextResponse } from "next/server";

import { DemoError } from "./demo";
import { DemoUnavailable } from "./otorga";

export function jsonOk(body: unknown, init?: ResponseInit) {
  return new NextResponse(JSON.stringify(body, (_, v) => (typeof v === "bigint" ? v.toString() : v)), {
    ...init,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...(init?.headers ?? {}) },
  });
}

export function jsonError(e: unknown) {
  if (e instanceof DemoUnavailable) return jsonOk({ error: "unavailable", message: e.message }, { status: 503 });
  if (e instanceof DemoError) return jsonOk({ error: "demo", message: e.message }, { status: e.status });
  const message = e instanceof Error ? e.message : String(e);
  return jsonOk({ error: "failed", message: message.slice(0, 500) }, { status: 500 });
}

export const isAccount = (s: unknown): s is string => typeof s === "string" && /^C[A-Z2-7]{55}$/.test(s);
export const isG = (s: unknown): s is string => typeof s === "string" && /^G[A-Z2-7]{55}$/.test(s);
