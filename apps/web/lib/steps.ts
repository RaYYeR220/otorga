import { rate, units } from "./format";
import { type Dict, fmt } from "./i18n";
import type { Step } from "./types";

/** A demo/keeper step in plain words. */
export function stepSentence(steps: Dict["steps"], st: Step): string {
  const d = st.data ?? {};
  const u = (k: string) => (d[k] !== undefined ? units(String(d[k])) : undefined);
  if (st.key.startsWith("failed.")) {
    return st.code !== undefined ? fmt(steps.failed, { code: st.code, reason: st.reason ?? "" }) : fmt(steps.failedPlain, { message: String(d.message ?? "") });
  }
  const tpl = (steps as Record<string, string>)[st.key] ?? st.key;
  return fmt(tpl, {
    amount: u("amount"),
    review: d.review as number | undefined,
    to_provider: u("to_provider"),
    to_client: u("to_client"),
    local: u("local"),
    currency: d.currency as string | undefined,
    rate: d.price !== undefined ? rate(String(d.price), Number(d.decimals ?? 14), 6) : undefined,
  });
}
