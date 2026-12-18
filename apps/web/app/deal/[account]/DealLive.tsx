"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import Addr from "@/components/Addr";
import { useNow } from "@/components/useNow";
import type { Net, RunStep } from "@/lib/data";
import { clock as fmtClock, short, units } from "@/lib/format";
import { type Dict, fmt } from "@/lib/i18n";
import { TONE, milestoneState } from "@/lib/status";
import { stepSentence } from "@/lib/steps";
import type { DealEvent, DealJson, Step } from "@/lib/types";

import s from "./deal.module.css";

export type DealText = Dict["deal"] & { try: Dict["try"]; steps: Dict["steps"]; common: Dict["common"]; studio: Dict["studio"] };

const PartyActions = dynamic(() => import("./PartyActions"), { ssr: false, loading: () => <p className={s.muted}>…</p> });

export default function DealLive(props: {
  initial: DealJson;
  t: DealText;
  recorded: { net: Net; ranAt?: string; steps: RunStep[] }[];
  as?: "provider" | "client";
  twFee?: string;
  cavos: boolean;
  keeper: boolean;
}) {
  const { t, recorded, as } = props;
  const [deal, setDeal] = useState(props.initial);
  const [events, setEvents] = useState<DealEvent[] | null>(null);
  const [eventsError, setEventsError] = useState(false);
  const [firing, setFiring] = useState(false);
  const [fired, setFired] = useState<Step[]>([]);
  const [fireError, setFireError] = useState<string | null>(null);
  const now = useNow(deal.now);
  const q = `network=${deal.network}`;

  useEffect(() => {
    const id = setInterval(async () => {
      const r = await fetch(`/api/deal/${deal.account}?${q}`, { cache: "no-store" }).catch(() => null);
      if (r?.ok) setDeal(await r.json());
    }, 5000);
    return () => clearInterval(id);
  }, [deal.account, q]);

  const signature = deal.milestones.map((m) => `${m.state.submittedAt}${+m.state.released}${+m.state.refunded}${+m.state.disputed}${+m.escrow.resolved}`).join("|");
  useEffect(() => {
    let live = true;
    fetch(`/api/deal/${deal.account}/events?${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { events: DealEvent[] }) => live && setEvents(j.events))
      .catch(() => live && setEventsError(true));
    return () => {
      live = false;
    };
  }, [deal.account, q, signature]);

  async function fireIt() {
    setFiring(true);
    setFireError(null);
    try {
      const r = await fetch("/api/fire", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account: deal.account }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message ?? j.error);
      setFired((f) => [...f, ...(j.steps as Step[])]);
      if (j.deal) setDeal(j.deal);
    } catch (e) {
      setFireError(e instanceof Error ? e.message : String(e));
    } finally {
      setFiring(false);
    }
  }

  const label = (a: string) =>
    a === deal.client
      ? t.try.client
      : a === deal.provider
        ? t.try.provider
        : a === deal.arbiter
          ? t.try.arbiter
          : a === deal.escrow
            ? t.try.escrow
            : a === deal.account
              ? t.try.account
              : a === deal.referee
                ? t.try.referee
                : a === props.twFee
                  ? t.steps.twFee
                  : short(a);

  function eventLine(e: DealEvent): string {
    const d = (e.data ?? {}) as Record<string, string>;
    const i = e.topics[2] ?? "";
    switch (`${e.source}:${e.name}`) {
      case "account:submitted":
        return `submit(${i}) · ${d.evidence ?? ""}`;
      case "account:released":
        return `released(${i}) · ${units(d.to_provider ?? "0")} → ${t.try.provider}, ${units(d.to_client ?? "0")} → ${t.try.client}`;
      case "account:disputed":
        return `dispute(${i}) · ${label(d.by ?? "")}: ${d.reason ?? ""}`;
      case "account:expired":
        return `expire(${i}) · ${units(d.amount ?? "0")} USDC → ${t.try.client}`;
      case "account:approved":
        return `approve(${i})`;
      case "referee:refunded":
        return `refund(${i}) · ${units(d.amount ?? "0")} USDC`;
      case "referee:ruled":
        return `rule(${i}) · ${units(d.to_provider ?? "0")} → ${t.try.provider}, ${units(d.to_client ?? "0")} → ${t.try.client}`;
      default:
        return e.name;
    }
  }

  return (
    <div className="wrap">
      <header className={s.head}>
        <p className="eyebrow">
          {t.title} · {deal.network}
        </p>
        <h1 className={s.title}>{deal.title}</h1>
        <p className={s.meta}>
          <span>
            {t.balance} <strong className="mono">{units(deal.escrowBalance)} USDC</strong>
          </span>
          <span>
            {t.terms} <span className="mono">{deal.termsHash.slice(0, 12)}…</span>
          </span>
        </p>
      </header>

      {deal.due.length > 0 && props.keeper && (
        <div className={s.due}>
          <p>{t.due}</p>
          <button type="button" className="btn btnAccent" onClick={fireIt} disabled={firing} data-testid="fire-it">
            {firing ? t.try.working : t.fireIt}
          </button>
        </div>
      )}
      {fireError && <p className={s.err}>{fireError}</p>}
      {fired.length > 0 && (
        <ul className={s.fired}>
          {fired.map((st, k) => (
            <li key={k}>
              <span>{stepSentence(t.steps, st)}</span>
              {st.hash && (
                <a className="mono" href={st.link ?? `${deal.explorer}/tx/${st.hash}`} target="_blank" rel="noreferrer">
                  {short(st.hash, 8)} ↗
                </a>
              )}
            </li>
          ))}
        </ul>
      )}

      {as && props.cavos && <PartyActions as={as} deal={deal} t={t} onDone={setDeal} />}

      <section className={s.section}>
        <h2>{t.milestones}</h2>
        <div className={s.milestones}>
          {deal.milestones.map((m) => {
            const { state, clock } = milestoneState(deal, m, now);
            const left = clock ? clock.end - now : 0;
            return (
              <article key={m.i} className={s.ms}>
                <header>
                  <h3>
                    {t.milestone} {m.i + 1}
                  </h3>
                  <span className="badge" data-tone={TONE[state]}>
                    <span className="dot" aria-hidden />
                    {t.state[state]}
                  </span>
                </header>
                {clock && !["released", "refunded", "resolved", "disputed"].includes(state) && (
                  <p className={s.clock}>
                    <span>{clock.kind === "review" ? t.review : t.deadline}</span>
                    <strong className="mono">{left > 0 ? fmtClock(left) : t.try.clockPassed}</strong>
                  </p>
                )}
                <dl className={s.kv}>
                  <dt>{t.amount}</dt>
                  <dd className="mono">{units(m.amount)} USDC</dd>
                  <dt>{t.settles}</dt>
                  <dd>{m.settlement.kind === "local" ? fmt(t.settlesLocal, { amount: units(m.settlement.amount), currency: m.settlement.currency }) : t.settlesToken}</dd>
                  <dt>{t.review}</dt>
                  <dd className="mono">{fmtClock(m.reviewSecs)}</dd>
                  <dt>{t.deadline}</dt>
                  <dd className="mono">{m.deadline ? new Date(m.deadline * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC" : t.none}</dd>
                  {m.escrow.evidence && (
                    <>
                      <dt>evidence</dt>
                      <dd className="mono">{m.escrow.evidence}</dd>
                    </>
                  )}
                  <dt>Trustless Work</dt>
                  <dd className="mono">
                    {m.escrow.status}
                    {m.escrow.approved ? " · approved" : ""}
                    {m.escrow.disputed ? " · disputed" : ""}
                    {m.escrow.released ? " · released" : ""}
                    {m.escrow.resolved ? " · resolved" : ""}
                  </dd>
                </dl>
              </article>
            );
          })}
        </div>
      </section>

      <section className={s.section}>
        <h2>{t.parties}</h2>
        <dl className={s.kv}>
          <dt>{t.try.client}</dt>
          <dd>
            <Addr addr={deal.client} explorer={deal.explorer} full />
          </dd>
          <dt>{t.try.provider}</dt>
          <dd>
            <Addr addr={deal.provider} explorer={deal.explorer} full />
          </dd>
          <dt>{t.try.arbiter}</dt>
          <dd>
            <Addr addr={deal.arbiter} explorer={deal.explorer} full />
          </dd>
        </dl>
      </section>

      <section className={s.section}>
        <h2>{t.contracts}</h2>
        <dl className={s.kv}>
          <dt>{t.try.escrow}</dt>
          <dd>
            <Addr addr={deal.escrow} explorer={deal.explorer} full />
          </dd>
          <dt>{t.try.account}</dt>
          <dd>
            <Addr addr={deal.account} explorer={deal.explorer} full />
          </dd>
          <dt>{t.try.referee}</dt>
          <dd>
            <Addr addr={deal.referee} explorer={deal.explorer} full />
          </dd>
          <dt>USDC</dt>
          <dd>
            <Addr addr={deal.token} explorer={deal.explorer} full />
          </dd>
          <dt>Reflector</dt>
          <dd>
            <Addr addr={deal.reflector} explorer={deal.explorer} full />
          </dd>
        </dl>
      </section>

      <section className={s.section}>
        <h2>{t.history}</h2>
        <p className={s.muted}>{t.historyNote}</p>
        {events === null && !eventsError && <p className={s.muted}>{t.loadingEvents}</p>}
        {events && events.length === 0 && <p className={s.muted}>{t.noEvents}</p>}
        {events && events.length > 0 && (
          <ol className={s.events}>
            {events.map((e) => (
              <li key={e.id}>
                <time className="mono">{e.at.replace("T", " ").slice(5, 19)}</time>
                <span className={s.src} data-src={e.source}>
                  {e.source}
                </span>
                <span className={s.ev}>
                  <code>{e.name}</code> <span>{eventLine(e) !== e.name ? eventLine(e) : ""}</span>
                </span>
                <a className="mono" href={`${deal.explorer}/tx/${e.txHash}`} target="_blank" rel="noreferrer">
                  {short(e.txHash, 6)} ↗
                </a>
              </li>
            ))}
          </ol>
        )}
        {recorded.map((r, k) => (
          <div key={k} className={s.recorded}>
            <h3>
              {t.recorded} · {r.ranAt?.replace("T", " ").slice(0, 16)} UTC
            </h3>
            <ul>
              {r.steps.map((x, n) => (
                <li key={n} data-ok={x.ok}>
                  <span>{x.ok ? "✓" : "✕"}</span>
                  <span>{x.step}</span>
                  {x.hash && (
                    <a className="mono" href={x.link ?? `${deal.explorer}/tx/${x.hash}`} target="_blank" rel="noreferrer">
                      {short(x.hash, 6)} ↗
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
