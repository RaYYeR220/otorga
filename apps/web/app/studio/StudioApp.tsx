"use client";

import "@/lib/client/buffer";

import { type DealTermsInput, cavosSigner } from "@otorga/sdk";
import { useCallback, useEffect, useMemo, useState } from "react";

import Addr from "@/components/Addr";
import { CavosRoot, useStellar } from "@/components/cavos/CavosRoot";
import { type AccountInfo, accountInfo } from "@/lib/client/horizon";
import { RelayedOtorga } from "@/lib/client/relayed";
import { toUnits, units } from "@/lib/format";
import type { Dict } from "@/lib/i18n";

import s from "./studio.module.css";

export interface StudioProps {
  t: Dict["studio"] & { common: Dict["common"]; state: Dict["deal"]["state"] };
  usdcIssuer: string;
  factory: string;
  explorer: string;
  demoArbiter: string;
}

const CURRENCIES = ["USDC", "MXN", "ARS", "BRL", "EUR", "GBP", "CAD", "CHF", "THB"] as const;
type Unit = "minutes" | "hours" | "days";
const SECS: Record<Unit, number> = { minutes: 60, hours: 3600, days: 86_400 };
const G = /^G[A-Z2-7]{55}$/;

interface Row {
  priced: (typeof CURRENCIES)[number];
  amount: string;
  buffer: string;
  reviewN: string;
  reviewUnit: Unit;
  deadlineN: string;
  deadlineUnit: Unit;
}

const newRow = (): Row => ({ priced: "USDC", amount: "5", buffer: "", reviewN: "3", reviewUnit: "days", deadlineN: "", deadlineUnit: "days" });

export default function StudioApp(props: StudioProps) {
  return (
    <CavosRoot>
      <Studio {...props} />
    </CavosRoot>
  );
}

interface LogLine {
  label: string;
  hash?: string;
  link?: string;
}

function Studio({ t, usdcIssuer, factory, explorer, demoArbiter }: StudioProps) {
  const c = useStellar();
  const [info, setInfo] = useState<AccountInfo | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<LogLine[]>([]);
  const [created, setCreated] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [provider, setProvider] = useState("");
  const [arbiter, setArbiter] = useState(demoArbiter);
  const [rows, setRows] = useState<Row[]>([newRow()]);
  const [quotes, setQuotes] = useState<Record<number, string>>({});

  const address = c.stellar?.address ?? c.address ?? null;

  const refresh = useCallback(async () => {
    if (!address) return;
    try {
      setInfo(await accountInfo(address, usdcIssuer));
    } catch {
      /* keep the last view */
    }
  }, [address, usdcIssuer]);

  useEffect(() => {
    void refresh();
  }, [refresh, c.walletStatus.isReady]);

  // what each local-value milestone is worth today, and a buffer suggestion
  useEffect(() => {
    rows.forEach(async (r, i) => {
      if (r.priced === "USDC" || !r.amount) return;
      const q = await fetch(`/api/quote?currency=${r.priced}&amount=${encodeURIComponent(r.amount)}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (q?.usdc) setQuotes((cur) => ({ ...cur, [i]: q.usdc }));
    });
  }, [rows.map((r) => `${r.priced}:${r.amount}`).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const bufferOf = (r: Row, i: number): bigint => {
    if (r.priced === "USDC") return safeUnits(r.amount);
    if (r.buffer) return safeUnits(r.buffer);
    const q = quotes[i];
    return q ? ((BigInt(q) * 125n) / 100n / 100_000n + 1n) * 100_000n : 0n; // +25%, rounded up to 0.01
  };
  const total = rows.reduce((sum, r, i) => sum + bufferOf(r, i), 0n);

  const valid = useMemo(
    // the account refuses the same terms (BadTerms): distinct parties, a review window of 30 s or more
    () =>
      title.trim().length > 0 &&
      G.test(provider) &&
      G.test(arbiter) &&
      provider !== address &&
      arbiter !== address &&
      arbiter !== provider &&
      rows.every((r, i) => bufferOf(r, i) > 0n && Number(r.reviewN) * SECS[r.reviewUnit] >= 30),
    [title, provider, arbiter, rows, quotes, address], // eslint-disable-line react-hooks/exhaustive-deps
  );

  async function run<T>(what: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(what);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setBusy(null);
      void refresh();
    }
  }

  function client() {
    const w = c.stellar!;
    return new RelayedOtorga({ network: "testnet", factory, signer: cavosSigner({ address: w.address, signXdr: (x) => w.signXdr(x) }) });
  }

  async function createAndFund() {
    const now = Math.floor(Date.now() / 1000);
    const milestones: DealTermsInput["milestones"] = rows.map((r, i) => ({
      amount: bufferOf(r, i),
      reviewSecs: Math.round(Number(r.reviewN) * SECS[r.reviewUnit]),
      deadline: r.deadlineN ? now + Math.round(Number(r.deadlineN) * SECS[r.deadlineUnit]) : 0,
      settlement: r.priced === "USDC" ? { kind: "token" } : { kind: "local", currency: r.priced, amount: toUnits(r.amount) },
    }));
    await run("create", async () => {
      const o = client();
      const deal = await o.createDeal({ title: title.trim(), provider, arbiter, milestones });
      setLog((l) => [...l, { label: `${t.created}: ${deal.account}`, hash: deal.hash, link: deal.link }]);
      setBusy("fund");
      const funded = await o.fund(deal, total);
      setLog((l) => [...l, { label: `${t.total} ${units(total)} USDC`, hash: funded.hash, link: funded.link }]);
      setCreated(deal.account);
    });
  }

  const status = c.walletStatus;
  const share = created && typeof window !== "undefined" ? `${window.location.origin}/deal/${created}?as=provider` : "";

  return (
    <div className={s.grid}>
      <section className={s.card}>
        <h2>{t.setup}</h2>
        {!c.isAuthenticated ? (
          <div className={s.stack}>
            <button type="button" className="btn btnPrimary" onClick={() => c.openModal()} disabled={c.isLoading}>
              {t.signIn}
            </button>
            {c.authError && <p className={s.err}>{c.authError}</p>}
          </div>
        ) : (
          <div className={s.stack}>
            <p className={s.row}>
              <span>{t.signedAs}</span>
              {address && <Addr addr={address} explorer={explorer} />}
              <button type="button" className={s.link} onClick={() => c.logout()}>
                {t.signOut}
              </button>
            </p>
            {status.needsDeviceApproval && (
              <button type="button" className="btn" onClick={() => run("device", () => c.authorizeDevice())} disabled={!!busy}>
                {busy === "device" ? "…" : t.device}
              </button>
            )}
            {status.isUndeployed && (
              <button type="button" className="btn btnPrimary" onClick={() => run("account", () => c.stellar!.create())} disabled={!!busy || !c.stellar}>
                {busy === "account" ? "…" : t.create}
              </button>
            )}
            {status.isReady && info && !info.trustsUsdc && (
              <button
                type="button"
                className="btn btnPrimary"
                onClick={() =>
                  run("trust", async () => {
                    const hash = await c.stellar!.addTrustline({ code: "USDC", issuer: usdcIssuer });
                    setLog((l) => [...l, { label: t.trust, hash, link: `${explorer}/tx/${hash}` }]);
                  })
                }
                disabled={!!busy}
              >
                {busy === "trust" ? "…" : t.trust}
              </button>
            )}
            {status.isReady && info?.trustsUsdc && (
              <>
                <p className={s.row}>
                  <span>{t.balance}</span>
                  <strong className="mono">{info.usdc}</strong>
                </p>
                <button
                  type="button"
                  className="btn"
                  disabled={!!busy}
                  onClick={() =>
                    run("faucet", async () => {
                      const r = await fetch("/api/studio/faucet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) });
                      const j = await r.json();
                      if (!r.ok) throw new Error(j.message ?? j.error);
                      setLog((l) => [...l, { label: `${t.faucet}`, hash: j.hash, link: j.link }]);
                    })
                  }
                >
                  {busy === "faucet" ? "…" : t.faucet}
                </button>
              </>
            )}
          </div>
        )}
        <p className={s.hint}>{t.approval}</p>
      </section>

      <section className={s.card}>
        <h2>{t.form}</h2>
        <label className={s.field}>
          <span>{t.dealTitle}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="Online menu in ES/EN/TR" />
        </label>
        <label className={s.field}>
          <span>{t.providerAddr}</span>
          <input className="input mono" value={provider} onChange={(e) => setProvider(e.target.value.trim())} placeholder="G…" spellCheck={false} />
          <small>{t.providerHint}</small>
        </label>
        <label className={s.field}>
          <span>{t.arbiterAddr}</span>
          <input className="input mono" value={arbiter} onChange={(e) => setArbiter(e.target.value.trim())} placeholder="G…" spellCheck={false} />
        </label>

        <fieldset className={s.milestones}>
          <legend>{t.milestones}</legend>
          {rows.map((r, i) => {
            const set = (p: Partial<Row>) => setRows((cur) => cur.map((x, k) => (k === i ? { ...x, ...p } : x)));
            return (
              <div key={i} className={s.ms}>
                <div className={s.msRow}>
                  <label className={s.field}>
                    <span>{t.priced}</span>
                    <select className="select" value={r.priced} onChange={(e) => set({ priced: e.target.value as Row["priced"], buffer: "" })}>
                      {CURRENCIES.map((cur) => (
                        <option key={cur}>{cur}</option>
                      ))}
                    </select>
                  </label>
                  <label className={s.field}>
                    <span>{t.amount}</span>
                    <input className="input mono" inputMode="decimal" value={r.amount} onChange={(e) => set({ amount: e.target.value })} />
                  </label>
                  {r.priced !== "USDC" && (
                    <label className={s.field}>
                      <span>{t.buffer}</span>
                      <input className="input mono" inputMode="decimal" value={r.buffer} placeholder={quotes[i] ? units(bufferOf({ ...r, buffer: "" }, i), 2) : ""} onChange={(e) => set({ buffer: e.target.value })} />
                      {quotes[i] && <small>≈ {units(quotes[i], 4)} USDC today</small>}
                    </label>
                  )}
                </div>
                <div className={s.msRow}>
                  <label className={s.field}>
                    <span>{t.reviewWindow}</span>
                    <span className={s.pair}>
                      <input className="input mono" inputMode="numeric" value={r.reviewN} onChange={(e) => set({ reviewN: e.target.value })} />
                      <select className="select" value={r.reviewUnit} onChange={(e) => set({ reviewUnit: e.target.value as Unit })}>
                        <option value="minutes">{t.minutes}</option>
                        <option value="hours">{t.hours}</option>
                        <option value="days">{t.days}</option>
                      </select>
                    </span>
                  </label>
                  <label className={s.field}>
                    <span>{t.deadline}</span>
                    <span className={s.pair}>
                      <input className="input mono" inputMode="numeric" value={r.deadlineN} placeholder={t.noDeadline} onChange={(e) => set({ deadlineN: e.target.value })} />
                      <select className="select" value={r.deadlineUnit} onChange={(e) => set({ deadlineUnit: e.target.value as Unit })}>
                        <option value="minutes">{t.minutes}</option>
                        <option value="hours">{t.hours}</option>
                        <option value="days">{t.days}</option>
                      </select>
                    </span>
                  </label>
                </div>
                {rows.length > 1 && (
                  <button type="button" className={s.link} onClick={() => setRows((cur) => cur.filter((_, k) => k !== i))}>
                    {t.remove}
                  </button>
                )}
              </div>
            );
          })}
          {rows.length < 10 && (
            <button type="button" className="btn btnQuiet" onClick={() => setRows((cur) => [...cur, newRow()])}>
              + {t.add}
            </button>
          )}
        </fieldset>

        <div className={s.submit}>
          <p>
            {t.total} <strong className="mono">{units(total, 2)} USDC</strong>
          </p>
          <button
            type="button"
            className="btn btnPrimary"
            disabled={!valid || !!busy || !status.isReady || !info?.trustsUsdc || Number(info?.usdc ?? 0) < Number(units(total).replace(/,/g, ""))}
            onClick={createAndFund}
          >
            {busy === "create" ? t.creating : busy === "fund" ? t.funding : t.createDeal}
          </button>
        </div>
        {error && <p className={s.err}>{error}</p>}
      </section>

      {(log.length > 0 || created) && (
        <section className={`${s.card} ${s.wide}`}>
          {created && (
            <div className={s.created}>
              <h2>{t.created}</h2>
              <p>{t.share}</p>
              <p className={s.share}>
                <input className="input mono" readOnly value={share} onFocus={(e) => e.currentTarget.select()} />
                <a className="btn btnPrimary" href={`/deal/${created}`}>
                  {t.view}
                </a>
              </p>
            </div>
          )}
          <ul className={s.log}>
            {log.map((l, i) => (
              <li key={i}>
                <span>{l.label}</span>
                {l.hash && (
                  <a className="mono" href={l.link ?? `${explorer}/tx/${l.hash}`} target="_blank" rel="noreferrer">
                    {l.hash.slice(0, 10)}… ↗
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function safeUnits(v: string): bigint {
  try {
    return toUnits(v || "0");
  } catch {
    return 0n;
  }
}
