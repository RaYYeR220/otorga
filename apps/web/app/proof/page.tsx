import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";

import Addr from "@/components/Addr";
import TxLink from "@/components/TxLink";
import { type ClausePath, REPO, clauseOf, liveNetworks, runsOf, site, testCounts } from "@/lib/data";
import { getDict } from "@/lib/i18n/server";

import s from "./proof.module.css";

export const metadata: Metadata = { title: "Proof" };

const PATHS: ClausePath[] = ["review", "deadline", "local", "refusal", "setup"];

export default async function ProofPage() {
  const { t } = await getDict();
  const tests = testCounts();
  const live = site.numbers?.live?.testnet ?? null;
  const tot = site.census?.totals;
  const stalled = tot?.stalled_excluding_test_like ?? tot?.stalled;

  return (
    <div className="wrap">
      <header className={s.head}>
        <h1 className={s.title}>{t.proof.title}</h1>
        <p className="lede">{t.proof.lede}</p>
        {live && (
          <dl className={s.sum}>
            {(
              [
                [Object.values(live.runs).reduce((a, b) => a + b, 0), t.proofStrip.runs],
                [live.transactions, t.proofStrip.txs],
                [live.nativeReleases, t.proofStrip.native],
                [live.deadlineRefunds, t.proofStrip.deadline],
                [live.localSettlements, t.proofStrip.local],
                [live.refusalsRecorded, t.proofStrip.refusals],
                [site.numbers?.tests?.total ?? tests.total, t.proofStrip.tests],
              ] as const
            ).map(([v, label]) => (
              <div key={label}>
                <dd>{v}</dd>
                <dt>{label}</dt>
              </div>
            ))}
          </dl>
        )}
      </header>

      <section className={s.block}>
        <h2>{t.proof.verify}</h2>
        <p className={s.note}>{t.proof.verifyBody}</p>
        <pre className={s.cmd}>
          <code>{`git clone ${REPO} && cd otorga\npnpm install && pnpm verify`}</code>
        </pre>
      </section>

      {liveNetworks.map((net) => {
        const dep = site.networks[net]!.deployment;
        const runs = runsOf(net);
        return (
          <div key={net}>
            <section className={s.block}>
              <h2>
                {t.proof.contracts} <span className="badge">{t.net[net]}</span>
              </h2>
              <dl className={s.kv}>
                {dep.release && (
                  <>
                    <dt>Release</dt>
                    <dd>
                      <a href={dep.release.url} target="_blank" rel="noreferrer" className="mono">
                        {dep.release.tag} ↗
                      </a>
                      {dep.deployedAt && <span className={s.note}> · {dep.deployedAt.replace("T", " ").slice(0, 16)} UTC</span>}
                    </dd>
                  </>
                )}
                <dt>{t.proof.factory}</dt>
                <dd>
                  <Addr addr={dep.factory} explorer={dep.explorer} full />
                </dd>
                {Object.entries(dep.wasm).map(([k, v]) => (
                  <Fragment key={k}>
                    <dt>
                      {t.proof.wasm} · {k}
                    </dt>
                    <dd className="mono">{v}</dd>
                  </Fragment>
                ))}
                <dt>USDC</dt>
                <dd>
                  <Addr addr={dep.usdc.contract} explorer={dep.explorer} full />
                </dd>
                <dt>Reflector FX</dt>
                <dd>
                  <Addr addr={dep.reflectorFx} explorer={dep.explorer} full />
                </dd>
                {typeof dep.lineage === "object" && (
                  <>
                    <dt>{t.steps.twFee}</dt>
                    <dd>
                      <Addr addr={dep.lineage.Testnet} explorer={dep.explorer} full />
                    </dd>
                  </>
                )}
              </dl>
            </section>

            <section className={s.block}>
              <h2>
                {t.proof.runs} <span className="badge">{t.net[net]}</span>
              </h2>
              {runs.length === 0 && <p className={s.note}>{t.proof.noRuns}</p>}
              {runs.map(({ kind, run }, n) => (
                <article key={n} className={s.run}>
                  <header className={s.runHead}>
                    <span className="mono">{kind}</span>
                    {run.ranAt && (
                      <span>
                        {t.proof.ranAt} {run.ranAt.replace("T", " ").slice(0, 16)} UTC
                      </span>
                    )}
                    {run.deal && (
                      <Link href={`/deal/${run.deal.account}?network=${net}`} className="mono">
                        {run.deal.account.slice(0, 8)}… →
                      </Link>
                    )}
                  </header>
                  {PATHS.map((p) => {
                    const steps = run.steps.filter((x) => clauseOf(x) === p);
                    if (!steps.length) return null;
                    return (
                      <div key={p} className={s.path}>
                        <h3>{t.proof.paths[p]}</h3>
                        <ul>
                          {steps.map((x, k) => (
                            <li key={k} data-ok={x.ok}>
                              <span className={s.mark}>{x.ok ? "✓" : "✕"}</span>
                              <span>
                                {x.step}
                                {x.error && <em className={s.err}> — {x.error}</em>}
                              </span>
                              {x.hash ? <TxLink hash={x.hash} link={x.link} explorer={dep.explorer} /> : <span className={s.note}>simulation</span>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </article>
              ))}
            </section>
          </div>
        );
      })}
      {!liveNetworks.includes("mainnet") && <p className={s.note}>{t.proof.mainnetPending}</p>}

      <section className={s.block}>
        <h2>
          {t.proof.tests} <span className="badge">{tests.total}</span>
        </h2>
        <p className={s.note}>{t.proof.testsNote}</p>
        <table className="table">
          <tbody>
            {Object.entries(site.tests.contracts).map(([k, v]) => (
              <tr key={k}>
                <td className="mono">contracts/{k}</td>
                <td>{v}</td>
              </tr>
            ))}
            {Object.entries(site.tests.packages).map(([k, v]) => (
              <tr key={k}>
                <td className="mono">packages/{k}</td>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {tot && stalled && (
        <section className={s.block} id="census">
          <h2>{t.proof.census}</h2>
          <dl className={s.kv}>
            <dt>{t.census.all}</dt>
            <dd>{String(tot.all_escrows ?? "—")}</dd>
            <dt>{t.census.funded}</dt>
            <dd>{String(tot.funded_ever ?? "—")}</dd>
            <dt>{t.census.stalled}</dt>
            <dd>
              {String(stalled.count ?? "—")} · {Number(stalled.usdc_held ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 })} USDC
            </dd>
            <dt>{t.census.delivered}</dt>
            <dd>{String(stalled.delivered_but_unpaid_any_approval_state ?? "—")}</dd>
            <dt>{t.census.archived}</dt>
            <dd>{String(stalled.balance_entry_archived ?? "—")}</dd>
            {tot.snapshot?.rpc_latest_ledger && (
              <>
                <dt>Snapshot</dt>
                <dd className="mono">
                  ledger {String(tot.snapshot.rpc_latest_ledger)} · {String(tot.snapshot.snapshot_at ?? "").slice(0, 16)}
                </dd>
              </>
            )}
          </dl>
          <p className={s.note}>
            <a href={`${REPO}/blob/main/census/README.md`} target="_blank" rel="noreferrer">
              {t.census.method} →
            </a>
          </p>
        </section>
      )}
    </div>
  );
}
