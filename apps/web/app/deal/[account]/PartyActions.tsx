"use client";

import "@/lib/client/buffer";

import { cavosSigner } from "@otorga/sdk";
import { useState } from "react";

import Addr from "@/components/Addr";
import { CavosRoot, useStellar } from "@/components/cavos/CavosRoot";
import { RelayedOtorga } from "@/lib/client/relayed";
import { short } from "@/lib/format";
import { fmt } from "@/lib/i18n";
import { isClosed } from "@/lib/status";
import type { DealJson } from "@/lib/types";

import type { DealText } from "./DealLive";
import s from "./deal.module.css";

interface Props {
  as: "provider" | "client";
  deal: DealJson;
  t: DealText;
  onDone: (d: DealJson) => void;
}

export default function PartyActions(props: Props) {
  return (
    <CavosRoot>
      <Panel {...props} />
    </CavosRoot>
  );
}

function Panel({ as, deal, t, onDone }: Props) {
  const c = useStellar();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ label: string; hash: string; link: string }[]>([]);
  const [evidence, setEvidence] = useState("");
  const address = c.stellar?.address ?? c.address;
  const role = as === "provider" ? deal.provider : deal.client;
  const matches = address === role;

  async function run(label: string, fn: (o: RelayedOtorga) => Promise<{ hash: string; link: string }>) {
    setBusy(label);
    setError(null);
    try {
      const w = c.stellar!;
      if (c.walletStatus.isUndeployed) await w.create();
      const o = new RelayedOtorga({ network: "testnet", signer: cavosSigner({ address: w.address, signXdr: (x) => w.signXdr(x) }) });
      const r = await fn(o);
      setSent((x) => [...x, { label, ...r }]);
      const fresh = await fetch(`/api/deal/${deal.account}`, { cache: "no-store" });
      if (fresh.ok) onDone(await fresh.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const open = deal.milestones.filter((m) => !isClosed(m) && !m.state.disputed);

  return (
    <section className={s.party}>
      <h2>{as === "provider" ? t.as.provider : t.as.client}</h2>
      {!c.isAuthenticated ? (
        <button type="button" className="btn btnPrimary" onClick={() => c.openModal()}>
          {t.as.login}
        </button>
      ) : !matches ? (
        <p className={s.muted}>
          {fmt(t.as.wrong, { address: short(address ?? "", 6), role: as === "provider" ? t.try.provider : t.try.client })}{" "}
          <button type="button" className={s.linkBtn} onClick={() => c.logout()}>
            {t.studio.signOut}
          </button>
        </p>
      ) : (
        <div className={s.partyBody}>
          <p className={s.muted}>
            {t.studio.signedAs} <Addr addr={address!} explorer={deal.explorer} />
          </p>
          {as === "provider" && (
            <>
              <label className={s.field}>
                <span>{t.as.evidence}</span>
                <input className="input" value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="https://…" />
              </label>
              <div className={s.btns}>
                {open
                  .filter((m) => !m.state.submittedAt)
                  .map((m) => (
                    <button
                      key={m.i}
                      type="button"
                      className="btn btnPrimary"
                      disabled={!!busy || !evidence.trim()}
                      onClick={() => run(`submit(${m.i})`, (o) => o.submit(deal.account, m.i, evidence.trim()))}
                    >
                      {t.as.deliver} {m.i + 1}
                    </button>
                  ))}
              </div>
            </>
          )}
          {as === "client" && (
            <div className={s.btns}>
              {open
                .filter((m) => m.state.submittedAt)
                .map((m) => (
                  <span key={m.i} className={s.btns}>
                    <button type="button" className="btn btnPrimary" disabled={!!busy} onClick={() => run(`approve(${m.i})`, (o) => o.approve(deal.account, m.i))}>
                      {t.try.approve} · {m.i + 1}
                    </button>
                    <button type="button" className="btn" disabled={!!busy} onClick={() => run(`dispute(${m.i})`, (o) => o.dispute(deal.account, m.i, "Objection from the client"))}>
                      {t.try.object} · {m.i + 1}
                    </button>
                  </span>
                ))}
            </div>
          )}
          <p className={s.muted}>{t.studio.approval}</p>
        </div>
      )}
      {busy && <p className={s.muted}>{t.try.working}</p>}
      {error && <p className={s.err}>{error}</p>}
      {sent.length > 0 && (
        <ul className={s.fired}>
          {sent.map((x) => (
            <li key={x.hash}>
              <code>{x.label}</code>
              <a className="mono" href={x.link} target="_blank" rel="noreferrer">
                {short(x.hash, 8)} ↗
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
