/** In-memory limits: per IP sliding windows and one daily cap for the whole deployment. */
const hits = new Map<string, number[]>();

export function allow(key: string, max: number, windowMs: number): { ok: boolean; retryIn: number } {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return { ok: false, retryIn: Math.ceil((windowMs - (now - list[0])) / 1000) };
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  }
  return { ok: true, retryIn: 0 };
}

let day = "";
let used = 0;

export function dailyCap(): { ok: boolean; used: number; cap: number } {
  const cap = Number(process.env.TRY_DAILY_CAP) || 400;
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    used = 0;
  }
  if (used >= cap) return { ok: false, used, cap };
  used++;
  return { ok: true, used, cap };
}

export function ipOf(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || req.headers.get("x-real-ip") || "local").trim();
}
