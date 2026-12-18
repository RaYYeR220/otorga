/** Amounts have 7 decimals on Stellar. */
export function units(v: string | bigint | number, max = 7): string {
  const n = BigInt(typeof v === "number" ? Math.trunc(v) : v);
  const neg = n < 0n;
  const a = neg ? -n : n;
  const whole = a / 10_000_000n;
  let frac = (a % 10_000_000n).toString().padStart(7, "0").slice(0, max).replace(/0+$/, "");
  if (frac.length < 2 && max >= 2 && frac.length > 0) frac = frac.padEnd(2, "0");
  return `${neg ? "-" : ""}${whole.toLocaleString("en-US")}${frac ? "." + frac : ""}`;
}

export function toUnits(s: string): bigint {
  const [w, f = ""] = s.trim().replace(/,/g, "").split(".");
  if (!/^\d+$/.test(w || "0") || !/^\d*$/.test(f)) throw new Error(`not an amount: ${s}`);
  return BigInt(w || "0") * 10_000_000n + BigInt((f + "0000000").slice(0, 7));
}

export function short(addr: string, n = 4): string {
  return addr.length > 2 * n + 1 ? `${addr.slice(0, n)}…${addr.slice(-n)}` : addr;
}

export function clock(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}:${String(ss).padStart(2, "0")}`;
}

export function explorerTx(explorer: string, hash: string) {
  return `${explorer}/tx/${hash}`;
}

export function explorerAddr(explorer: string, addr: string) {
  return `${explorer}/${addr.startsWith("C") ? "contract" : "account"}/${addr}`;
}

/** Reflector prices: USD per unit with `decimals` decimals. */
export function rate(price: string | bigint, decimals: number, digits = 4): string {
  const p = Number(BigInt(price)) / 10 ** decimals;
  return p.toFixed(digits);
}
