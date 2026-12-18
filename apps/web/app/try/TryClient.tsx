"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Addr from "@/components/Addr";
import { useNow } from "@/components/useNow";
import { clock as fmtClock, rate, short, units } from "@/lib/format";
import { type Dict, fmt } from "@/lib/i18n";
import { type MState, TONE, milestoneState } from "@/lib/status";
import { stepSentence } from "@/lib/steps";
import type { DealJson, Step } from "@/lib/types";

import s from "./try.module.css";

type Scenario = "quiet" | "pesos" | "never";
type Role = "client" | "provider" | "arbiter" | "keeper";

export type TryText = Dict["try"] & { steps: Dict["steps"]; state: Dict["deal"]["state"]; common: Dict["common"] };

interface Quote {
  currency: string;
  amount: string;
  usdc: string;
  price: string;
  decimals: number;
  timestamp: number;
}

interface Run {
  scenario: Scenario;
  account: string;
  deal: DealJson;
  parties: Record<Role, string>;
  steps: Step[];
  quote?: Quote;
}

const DEADLINE_SECS = 90;
const LEDGER_SLACK = 3; // the server waits the rest for the ledger clock (it closes every ~5 s)

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message ?? j.error ?? `HTTP ${r.status}`);
  return j as T;
}

export default function TryClient({
  t,
  explorer,
  twFee,
  configured,
  pick,
  autostart,
}: {
  t: TryText;
  explorer: string;
  twFee?: string;
  configured: boolean;
  pick?: Scenario;
  autostart?: boolean;
}) {
  const [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [silent, setSilent] = useState(false);
  const [recycling, setRecycling] = useState(false);
  const logEnd = useRef<HTMLLIElement | null>(null);
  const panel = useRef<HTMLElement | null>(null);
  const now = useNow(run?.deal.now);

  // deep links: /try?s=quiet|pesos|never (&start=1 starts it once per tab)
  useEffect(() => {
    if (!pick) return;
    const card = document.getElementById(`scenario-${pick}`);
    card?.scrollIntoView({ block: "center" });
    card?.querySelector("button")?.focus({ preventScroll: true });
    const key = `otorga-autostart-${pick}`;
    if (autostart && configured && !sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, "1");
      void start(pick);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const addSteps = useCallback((steps: Step[], deal?: DealJson) => {
    setRun((r) => (r ? { ...r, steps: [...r.steps, ...steps], deal: deal ?? r.deal } : r));
  }, []);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [run?.steps.length]);

  // live state
  useEffect(() => {
    if (!run) return;
    const id = setInterval(async () => {
      if (busy) return;
      const r = await fetch(`/api/deal/${run.account}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok) return;
      const deal = (await r.json()) as DealJson;
      setRun((cur) => (cur && cur.account === deal.account ? { ...cur, deal } : cur));
    }, 4000);
    return () => clearInterval(id);
  }, [run?.account, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  // live rate for the local-value scenario
  useEffect(() => {
    if (!run?.quote) return;
    const q = run.quote;
    const id = setInterval(async () => {
      const r = await fetch(`/api/quote?currency=${q.currency}&amount=${units(q.amount)}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok) return;
      const n = (await r.json()) as Quote;
      setRun((cur) => (cur ? { ...cur, quote: n } : cur));
    }, 30_000);
    return () => clearInterval(id);
  }, [run?.quote?.currency]); // eslint-disable-line react-hooks/exhaustive-deps

  async function start(scenario: Scenario) {
    setError(null);
    setSilent(false);
    setBusy("start");
    setRun(null);
    try {
      const r = await post<{ account: string; deal: DealJson; parties: Record<Role, string>; steps: Step[]; quote?: Quote }>("/api/try/start", { scenario });
      setRun({ scenario, ...r });
      requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function recycle() {
    setRecycling(true);
    try {
      const r = await post<{ step: Step | null }>("/api/try/recycle", {});
      if (r.step) addSteps([r.step]);
    } catch {
      /* the next run sweeps it */
    } finally {
      setRecycling(false);
    }
  }

  async function act(action: string, split?: string) {
    if (!run) return;
    setError(null);
    setBusy(action);
    try {
      const r = await post<{ steps: Step[]; closed: boolean; deal: DealJson }>("/api/try/act", { account: run.account, action, split });
      addSteps(r.steps, r.deal);
      if (r.closed) void recycle();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const labels = useMemo(() => {
    const m: Record<string, string> = {};
    if (!run) return m;
    m[run.parties.client] = t.client;
    m[run.parties.provider] = t.provider;
    m[run.parties.arbiter] = t.arbiter;
    m[run.parties.keeper] = t.keeper;
    m[run.deal.escrow] = t.escrow;
    m[run.deal.account] = t.account;
    m[run.deal.referee] = t.referee;
    if (twFee) m[twFee] = t.steps.twFee;
    return m;
  }, [run?.account]); // eslint-disable-line react-hooks/exhaustive-deps

  const sentence = (st: Step) => stepSentence(t.steps, st);

  const m = run?.deal.milestones[0];
  const ms = run && m ? milestoneState(run.deal, m, now) : null;
  const state: MState | undefined = ms?.state;
  const clock = ms?.clock;
  const left = clock ? clock.end - now : 0;
  const total = clock ? (clock.kind === "deadline" ? DEADLINE_SECS : clock.total) : 0;
  const pastBy = clock ? now - clock.end : 0;
  const ready = pastBy >= LEDGER_SLACK;
  const done = state === "released" || state === "refunded" || state === "resolved";
  const isLocal = m?.settlement.kind === "local";

  const scenarios: { id: Scenario; name: string; body: string; spec: string }[] = [
    { id: "quiet", name: t.quiet.name, body: t.quiet.body, spec: "submit · approve_milestone · release_milestone_funds" },
    { id: "pesos", name: t.pesos.name, body: t.pesos.body, spec: "submit · fire · Reflector lastprice" },
    { id: "never", name: t.never.name, body: t.never.body, spec: "dispute_milestone · expire · resolve_milestone_dispute" },
  ];

  return (
    <div className="wrap">
      <section className={s.head}>
        <p className="eyebrow">Stellar testnet</p>
        <h1 className={s.title}>{t.title}</h1>
        <p className="lede">{t.lede}</p>
        <p className={s.note}>{t.noWallet}</p>
      </section>

      {!configured && <div className={s.error}>{t.unavailable}</div>}

      <section aria-label={t.pick} className={s.pick} data-compact={run || busy === "start" ? "" : undefined}>
        {scenarios.map((sc) => (
          <article key={sc.id} id={`scenario-${sc.id}`} className={s.card} data-active={run?.scenario === sc.id || (!run && pick === sc.id) || undefined}>
            <h2>{sc.name}</h2>
            <p>{sc.body}</p>
            <p className={`mono ${s.spec}`}>{sc.spec}</p>
            <a className={s.deep} href={`/try?s=${sc.id}`}>
              /try?s={sc.id}
            </a>
            <button
              type="button"
              className={`btn ${run?.scenario === sc.id ? "" : "btnPrimary"}`}
              disabled={!configured || !!busy}
              onClick={() => start(sc.id)}
              data-testid={`start-${sc.id}`}
            >
              {busy === "start" ? t.working : run?.scenario === sc.id ? t.again : t.start}
            </button>
          </article>
        ))}
      </section>

      {busy === "start" && (
        <div className={s.starting} role="status">
          <span className={s.spinner} aria-hidden />
          {t.starting}
        </div>
      )}

      {error && (
        <div className={s.error} role="alert">
          <strong>{t.errorTitle}.</strong> {error}
        </div>
      )}

      {run && m && state && (
        <section className={s.run} aria-live="polite" ref={panel}>
          <div className={s.panel}>
            <div className={s.dealHead}>
              <div>
                <p className="eyebrow">{scenarios.find((x) => x.id === run.scenario)?.name}</p>
                <h2 className={s.dealTitle}>{run.deal.title}</h2>
              </div>
              <span className="badge" data-tone={TONE[state]} data-testid="state">
                <span className="dot" aria-hidden />
                {t.state[state]}
              </span>
            </div>

            <div className={s.clock} data-state={state}>
              {clock && !done && state !== "disputed" && (clock.kind === "review" || run.scenario === "never" || state === "overdue") ? (
                <>
                  <div className={s.clockRow}>
                    <span>{clock.kind === "review" ? t.clockReview : t.clockDeadline}</span>
                    <strong className="mono" data-testid="clock">
                      {left > 0 ? fmtClock(left) : t.clockPassed}
                    </strong>
                  </div>
                  <div className={s.bar}>
                    <span style={{ width: `${total ? Math.min(100, Math.max(0, (1 - left / total) * 100)) : 100}%` }} />
                  </div>
                </>
              ) : (
                <div className={s.clockRow}>
                  <span>{m.settlement.kind === "local" ? `${units(m.settlement.amount)} ${m.settlement.currency}` : `${units(m.amount)} USDC`}</span>
                  <strong>{t.state[state]}</strong>
                </div>
              )}
            </div>

            {isLocal && run.quote && (
              <dl className={s.quote}>
                <div>
                  <dt>{t.rate}</dt>
                  <dd className="mono">
                    1 {run.quote.currency} = {rate(run.quote.price, run.quote.decimals, 6)} USD
                  </dd>
                </div>
                <div>
                  <dt>{t.updated}</dt>
                  <dd className="mono">{new Date(run.quote.timestamp * 1000).toISOString().slice(11, 19)} UTC</dd>
                </div>
                <div>
                  <dt>{t.owed}</dt>
                  <dd className="mono">
                    {units(run.quote.amount)} {run.quote.currency} = {units(run.quote.usdc)} USDC
                  </dd>
                </div>
                <div>
                  <dt>{t.buffer}</dt>
                  <dd className="mono">{units(m.amount)} USDC</dd>
                </div>
              </dl>
            )}

            <div className={s.actions}>
              <p className="eyebrow">{t.actions}</p>
              {state === "waiting" && run.scenario !== "never" && (
                <Action label={t.deliver} hint={t.deliverHint} primary onClick={() => act("deliver")} busy={busy === "deliver"} disabled={!!busy} id="deliver" />
              )}
              {(state === "overdue" || (state === "waiting" && run.scenario === "never")) && (
                <>
                  <Action
                    label={t.refund}
                    hint={t.refundHint}
                    primary
                    onClick={() => act("fire")}
                    busy={busy === "fire"}
                    disabled={!!busy || !ready}
                    id="fire"
                    note={!ready && left > 0 ? fmtClock(left) : undefined}
                  />
                  {run.scenario === "never" && (
                    <Action label={t.earlyRefund} hint={t.earlyHint} onClick={() => act("early")} busy={busy === "early"} disabled={!!busy || left <= 0} id="early" />
                  )}
                </>
              )}
              {(state === "review" || state === "silent") && (
                <>
                  <Action
                    label={t.fire}
                    hint={isLocal ? t.fireLocalHint : t.fireHint}
                    primary={state === "silent"}
                    onClick={() => act("fire")}
                    busy={busy === "fire"}
                    disabled={!!busy || !ready}
                    id="fire"
                    note={!ready ? fmtClock(Math.max(0, left)) : undefined}
                  />
                  {state === "review" && (
                    <Action
                      label={t.silent}
                      hint={silent ? t.silentOn : t.silentHint}
                      onClick={() => setSilent(true)}
                      pressed={silent}
                      disabled={!!busy}
                      id="silent"
                    />
                  )}
                  {state === "review" && <Action label={t.early} hint={t.earlyHint} onClick={() => act("early")} busy={busy === "early"} disabled={!!busy || left <= 1} id="early" />}
                  <Action label={t.approve} hint={t.approveHint} onClick={() => act("approve")} busy={busy === "approve"} disabled={!!busy} id="approve" />
                  <Action label={t.object} hint={t.objectHint} onClick={() => act("object")} busy={busy === "object"} disabled={!!busy} id="object" />
                </>
              )}
              {state === "disputed" && (
                <div className={s.rule}>
                  <p>{t.rule}</p>
                  <div className={s.ruleRow}>
                    <button type="button" className="btn" disabled={!!busy} onClick={() => act("rule", "provider")} data-testid="rule-provider">
                      {t.ruleProvider}
                    </button>
                    <button type="button" className="btn" disabled={!!busy} onClick={() => act("rule", "half")} data-testid="rule-half">
                      {t.ruleHalf}
                    </button>
                    <button type="button" className="btn" disabled={!!busy} onClick={() => act("rule", "client")} data-testid="rule-client">
                      {t.ruleClient}
                    </button>
                  </div>
                </div>
              )}
              {done && (
                <div className={s.done}>
                  <p>{recycling ? t.recycling : t.done}</p>
                  <button type="button" className="btn btnPrimary" disabled={!!busy} onClick={() => start(run.scenario)}>
                    {t.again}
                  </button>
                </div>
              )}
              {run.scenario !== "never" && m.deadline > 0 && !m.state.submittedAt && !done && state !== "overdue" && (
                <p className={s.safety} data-testid="abandon">
                  {fmt(t.abandon, { time: new Date(m.deadline * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) })}
                </p>
              )}
              {busy && busy !== "start" && (
                <p className={s.sending} role="status">
                  <span className={s.spinner} aria-hidden /> {t.working}
                </p>
              )}
            </div>


          </div>

          <div className={s.logWrap}>
            <p className="eyebrow">{t.log}</p>
            <ol className={s.log} data-testid="log">
              {run.steps.map((st, n) => (
                <li key={`${st.key}-${n}`} data-ok={st.ok} data-key={st.key}>
                  <span className={s.mark} aria-hidden>
                    {st.ok ? "✓" : "✕"}
                  </span>
                  <div>
                    <p>{sentence(st)}</p>
                    {st.transfers && st.transfers.length > 0 && (
                      <ul className={s.transfers}>
                        {st.transfers.map((tr, k) => (
                          <li key={k} className="mono">
                            {labels[tr.from] ?? short(tr.from)} → {labels[tr.to] ?? short(tr.to)} <strong>{units(tr.amount)} USDC</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className={s.meta}>
                      {st.by && (
                        <span>
                          {t.steps.by} {t[st.by as Role] ?? st.by}
                        </span>
                      )}
                      {!st.ok && st.hash && <span>{t.steps.simulation}</span>}
                      {st.hash && (
                        <a href={st.link ?? `${explorer}/tx/${st.hash}`} target="_blank" rel="noreferrer" className="mono" data-testid="tx">
                          {short(st.hash, 8)} ↗
                        </a>
                      )}
                    </p>
                  </div>
                </li>
              ))}
              <li ref={logEnd} className={s.logEnd} aria-hidden />
            </ol>
          </div>

          <div className={`${s.panel} ${s.whoPanel}`}>
            <dl className={s.who}>
                <dt>{t.parties}</dt>
                <dd>
                  {(["client", "provider", "arbiter", "keeper"] as const).map((r) => (
                    <span key={r} className={s.party}>
                      <span>{t[r]}</span>
                      <Addr addr={run.parties[r]} explorer={explorer} />
                      {r === "keeper" && <em>{t.keeperNote}</em>}
                    </span>
                  ))}
                </dd>
                <dt>{t.contracts}</dt>
                <dd>
                  {(
                    [
                      ["escrow", run.deal.escrow],
                      ["account", run.deal.account],
                      ["referee", run.deal.referee],
                    ] as const
                  ).map(([k, a]) => (
                    <span key={k} className={s.party}>
                      <span>{t[k]}</span>
                      <Addr addr={a} explorer={explorer} />
                    </span>
                  ))}
                </dd>
              </dl>
              <Link href={`/deal/${run.account}`} className={s.dealLink}>
                {t.deal} →
              </Link>
          </div>
        </section>
      )}
    </div>
  );
}

function Action(p: {
  label: string;
  hint: string;
  onClick: () => void;
  primary?: boolean;
  busy?: boolean;
  disabled?: boolean;
  pressed?: boolean;
  note?: string;
  id: string;
}) {
  return (
    <button
      type="button"
      className={s.action}
      data-primary={p.primary || undefined}
      aria-pressed={p.pressed}
      onClick={p.onClick}
      disabled={p.disabled}
      data-testid={`act-${p.id}`}
    >
      <span className={s.actionLabel}>
        {p.label}
        {p.note && <span className="mono">{p.note}</span>}
        {p.busy && <span className={s.spinner} aria-hidden />}
      </span>
      <span className={s.actionHint}>{p.hint}</span>
    </button>
  );
}
