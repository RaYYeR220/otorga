import Link from "next/link";

import Hero from "@/components/hero/Hero";
import { REPO, deployment, proofCounts, site, testCounts } from "@/lib/data";
import { getDict } from "@/lib/i18n/server";

import s from "./home.module.css";

const SAMPLE = `import { Otorga, keypairSigner } from "@otorga/sdk";

const otorga = new Otorga({ network: "testnet", signer: keypairSigner(secret) });

// one transaction: a Trustless Work escrow from Trustless Work's own wasm,
// its Otorga account and its referee
const deal = await otorga.createDeal({
  title: "Logo for Café Valparaíso",
  provider: "G…",
  arbiter: "G…",
  milestones: [
    { amount: 100_0000000n, reviewSecs: 3 * 86_400, deadline: 0, settlement: { kind: "token" } },
    { amount: 30_0000000n, reviewSecs: 3 * 86_400, deadline: 0,
      settlement: { kind: "local", currency: "MXN", amount: 500_0000000n } },
  ],
});
await otorga.fund(deal, 130_0000000n);

// three days of silence later, anyone, holding no role:
await keeper.fireNative(deal, 0); // Trustless Work approve_milestone + release_milestone_funds
await keeper.fire(deal, 1);       // MX$500 at the live Reflector rate, the rest back`;

const num = (v: unknown, digits = 0) =>
  typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)))
    ? Number(v).toLocaleString("en-US", { maximumFractionDigits: digits })
    : undefined;

export default async function Home() {
  const { t } = await getDict();
  const dep = deployment("testnet");
  const counts = proofCounts("testnet");
  const tests = testCounts();
  const census = site.census;
  const tot = census?.totals;
  const stalled = tot?.stalled_excluding_test_like ?? tot?.stalled;
  const clauses = [
    { key: "review", c: t.how.review, fns: ["submit", "approve_milestone", "release_milestone_funds", "__check_auth"] },
    { key: "deadline", c: t.how.deadline, fns: ["expire", "dispute_milestone", "resolve_milestone_dispute"] },
    { key: "local", c: t.how.local, fns: ["fire", "lastprice", "release_milestone_funds"] },
  ] as const;
  const roles = [
    [t.dropin.approver, t.dropin.account],
    [t.dropin.serviceProvider, t.dropin.account],
    [t.dropin.releaseSigner, t.dropin.account],
    [t.dropin.platform, t.dropin.account],
    [t.dropin.disputeResolver, t.dropin.referee],
    [t.dropin.receiver, t.dropin.receiverHolder],
  ];

  return (
    <>
      <Hero t={t} />

      <section id="how" className="section">
        <div className="wrap">
          <div className={s.head}>
            <h2 className={s.h2}>{t.how.title}</h2>
            <p className="lede">{t.how.lede}</p>
          </div>
          <ol className={s.clauses}>
            {clauses.map(({ key, c, fns }, n) => (
              <li key={key} className={s.clause}>
                <span className={s.num}>0{n + 1}</span>
                <h3>{c.verb}</h3>
                <p className={s.clauseName}>{c.name}</p>
                <p>{c.body}</p>
                <p className={s.fns}>
                  {fns.map((f) => (
                    <code key={f}>{f}</code>
                  ))}
                </p>
              </li>
            ))}
          </ol>
          <p className={s.objection}>{t.how.objection}</p>
        </div>
      </section>

      <section className="section">
        <div className={`wrap ${s.split}`}>
          <div className={s.stack}>
            <h2 className={s.h2}>{t.dropin.title}</h2>
            <p className="lede">{t.dropin.lede}</p>
            <table className="table">
              <thead>
                <tr>
                  <th>{t.dropin.roles}</th>
                  <th>{t.dropin.holder}</th>
                </tr>
              </thead>
              <tbody>
                {roles.map(([r, h]) => (
                  <tr key={r}>
                    <td>{r}</td>
                    <td>{h}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={s.small}>{t.dropin.attach}</p>
            {dep && (
              <p className={s.small}>
                {t.dropin.wasm}: <code title={dep.wasm.trustlessWorkEscrow}>{dep.wasm.trustlessWorkEscrow.slice(0, 16)}…</code>
              </p>
            )}
          </div>
          <pre className={s.code}>
            <code>{SAMPLE}</code>
          </pre>
        </div>
      </section>

      {tot && stalled && (
        <section className="section" id="census">
          <div className="wrap">
            <div className={s.head}>
              <p className="eyebrow">Stellar mainnet</p>
              <h2 className={s.h2}>{t.census.title}</h2>
              <p className="lede">{t.census.lede}</p>
            </div>
            <dl className={s.figures}>
              {num(tot.all_escrows) && (
                <div>
                  <dd>{num(tot.all_escrows)}</dd>
                  <dt>{t.census.all}</dt>
                </div>
              )}
              {num(stalled.count) && (
                <div>
                  <dd>{num(stalled.count)}</dd>
                  <dt>{t.census.stalled}</dt>
                </div>
              )}
              {num(stalled.usdc_held) && (
                <div>
                  <dd>{num(stalled.usdc_held, 2)}</dd>
                  <dt>{t.census.held}</dt>
                </div>
              )}
              {num(stalled.days_since_last_activity?.median) && (
                <div>
                  <dd>{num(stalled.days_since_last_activity?.median, 1)}</dd>
                  <dt>{t.census.median}</dt>
                </div>
              )}
              {num(stalled.delivered_but_unpaid_any_approval_state) && (
                <div>
                  <dd>{num(stalled.delivered_but_unpaid_any_approval_state)}</dd>
                  <dt>{t.census.delivered}</dt>
                </div>
              )}
            </dl>
            {census.stalled.length > 0 && (
              <div className="scrollX">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t.census.contract}</th>
                      <th>{t.census.days}</th>
                      <th>{t.census.heldCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {census.stalled
                      .filter((r) => !r.testLike)
                      .slice(0, 8)
                      .map((r) => (
                        <tr key={r.contract}>
                          <td>
                            <a className="mono" href={`https://stellar.expert/explorer/public/contract/${r.contract}`} target="_blank" rel="noreferrer">
                              {r.contract.slice(0, 8)}…{r.contract.slice(-4)}
                            </a>{" "}
                            <span className={s.muted}>{r.version}</span>
                          </td>
                          <td className="mono">{num(r.days, 1)}</td>
                          <td className="mono">
                            {num(r.held, 2)} / {num(r.amount, 2)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className={s.small}>
              {t.census.note}{" "}
              <a href={`${REPO}/blob/main/census/README.md`} target="_blank" rel="noreferrer">
                {t.census.method} →
              </a>
            </p>
          </div>
        </section>
      )}

      <section className="section">
        <div className="wrap">
          <div className={s.proofHead}>
            <h2 className={s.h2}>{t.proofStrip.title}</h2>
            <Link href="/proof">{t.proofStrip.more} →</Link>
          </div>
          <dl className={s.strip}>
            <div>
              <dd>{counts.runs}</dd>
              <dt>{t.proofStrip.runs}</dt>
            </div>
            <div>
              <dd>{counts.txs}</dd>
              <dt>{t.proofStrip.txs}</dt>
            </div>
            <div>
              <dd>{counts.clauses}/3</dd>
              <dt>{t.proofStrip.clauses}</dt>
            </div>
            <div>
              <dd>{counts.refusals}</dd>
              <dt>{t.proofStrip.refusals}</dt>
            </div>
            <div>
              <dd>{tests.total}</dd>
              <dt>{t.proofStrip.tests}</dt>
            </div>
          </dl>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <h2 className={s.h2}>{t.limits.title}</h2>
          <ul className={s.limits}>
            {t.limits.items.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
