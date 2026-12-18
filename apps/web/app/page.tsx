import Link from "next/link";

import Hero from "@/components/hero/Hero";
import { REPO, deployment, heroTxs, proofCounts, site, testCounts } from "@/lib/data";
import { fmt } from "@/lib/i18n";
import { getDict } from "@/lib/i18n/server";

import s from "./home.module.css";

const SAMPLE = `import { Otorga, keypairSigner } from "@otorga/sdk";

const otorga = new Otorga({ network: "testnet", signer: keypairSigner(secret) });

// one transaction: a Trustless Work escrow from Trustless Work's
// own wasm, its Otorga account and its referee
const deal = await otorga.createDeal({
  title: "Online menu in ES/EN/TR",
  provider: "G…",
  arbiter: "G…",
  milestones: [
    { amount: 100_0000000n, reviewSecs: 3 * 86_400, deadline: 0,
      settlement: { kind: "token" } },
    { amount: 30_0000000n, reviewSecs: 3 * 86_400, deadline: 0,
      settlement: { kind: "local", currency: "MXN", amount: 500_0000000n } },
  ],
});
await otorga.fund(deal, 130_0000000n);

// 72 hours of silence later, anyone, holding no role:
await keeper.fireNative(deal, 0); // TW approve_milestone + release_milestone_funds
await keeper.fire(deal, 1);       // MX$500 at the live Reflector rate`;

const n = (v: unknown, digits = 0) =>
  typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)))
    ? Number(v).toLocaleString("en-US", { maximumFractionDigits: digits })
    : undefined;

export default async function Home() {
  const { lang, t } = await getDict();
  const dep = deployment("testnet");
  const counts = proofCounts("testnet");
  const tests = site.numbers?.tests?.total ?? testCounts().total;
  const live = site.numbers?.live?.testnet ?? null;
  const cen = site.numbers?.census;
  const stalled = cen?.stalledNonTest;
  const snapDate = cen ? new Date(cen.snapshot.at).toISOString().slice(0, 16).replace("T", " ") : "";
  const num = (v: number, d = 0) => (lang === "es" ? v.toLocaleString("es-ES", { maximumFractionDigits: d }) : v.toLocaleString("en-US", { maximumFractionDigits: d }));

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
  const strip = live
    ? [
        [Object.values(live.runs).reduce((a, b) => a + b, 0), t.proofStrip.runs],
        [live.transactions, t.proofStrip.txs],
        [live.nativeReleases, t.proofStrip.native],
        [live.deadlineRefunds, t.proofStrip.deadline],
        [live.localSettlements, t.proofStrip.local],
        [live.refusalsRecorded, t.proofStrip.refusals],
        [tests, t.proofStrip.tests],
      ]
    : [
        [counts.runs, t.proofStrip.runs],
        [counts.txs, t.proofStrip.txs],
        [`${counts.clauses}/3`, t.proofStrip.clauses],
        [counts.refusals, t.proofStrip.refusals],
        [tests, t.proofStrip.tests],
      ];

  return (
    <>
      <Hero t={t.hero} tx={heroTxs()} />

      {cen && stalled && (
        <section className={`section ${s.census}`} id="census">
          <div className="wrap">
            <p className="eyebrow">Stellar mainnet · Trustless Work</p>
            <h2 className={s.big}>
              {fmt(t.census.headline, { count: "\u0001", usdc: "\u0002", days: "\u0003" })
                .split(/([\u0001-\u0003])/)
                .map((part, i) =>
                  part === "\u0001" ? (
                    <em key={i}>{stalled.count}</em>
                  ) : part === "\u0002" ? (
                    <em key={i}>{num(stalled.usdc, 2)}</em>
                  ) : part === "\u0003" ? (
                    <em key={i}>{num(Math.floor(stalled.daysSinceLastActivity.median))}</em>
                  ) : (
                    part
                  ),
                )}
            </h2>
            <p className={s.second}>{fmt(t.census.second, { delivered: stalled.deliveredButUnpaid, disputes: stalled.openDisputes })}</p>
            <p className={s.cite}>
              {fmt(t.census.cite, { escrows: num(cen.escrows), ledger: cen.snapshot.ledger, date: snapDate })}{" "}
              <a href={`${REPO}/blob/main/census/README.md`} target="_blank" rel="noreferrer">
                {t.census.method} ↗
              </a>{" "}
              <Link href="/proof#census">{t.census.proofLink} →</Link>
            </p>
            {site.census && site.census.stalled.length > 0 && (
              <div className={`scrollX ${s.rows}`}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t.census.contract}</th>
                      <th>{t.census.days}</th>
                      <th>{t.census.heldCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {site.census.stalled
                      .filter((r) => !r.testLike)
                      .slice(0, 6)
                      .map((r) => (
                        <tr key={r.contract}>
                          <td>
                            <a className="mono" href={`https://stellar.expert/explorer/public/contract/${r.contract}`} target="_blank" rel="noreferrer">
                              {r.contract.slice(0, 8)}…{r.contract.slice(-4)}
                            </a>{" "}
                            <span className={s.muted}>{r.version}</span>
                          </td>
                          <td className="mono">{n(r.days, 1)}</td>
                          <td className="mono">
                            {n(r.held, 2)} / {n(r.amount, 2)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      <section id="how" className="section">
        <div className="wrap">
          <div className={s.head}>
            <p className="eyebrow">{t.nav.how}</p>
            <h2 className={s.h2}>{t.how.title}</h2>
            <p className="lede">{t.how.lede}</p>
          </div>
          <ol className={s.clauses}>
            {clauses.map(({ key, c, fns }, i) => (
              <li key={key} className={s.clause}>
                <span className={s.num}>0{i + 1} · {c.name}</span>
                <h3>{c.verb}</h3>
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
            <p className="eyebrow">Drop-in</p>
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
                    <td className={h === t.dropin.receiverHolder ? undefined : s.holder}>{h}</td>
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
            {dep && (
              <p className={s.small}>
                Testnet ·{" "}
                {dep.release ? (
                  <a href={dep.release.url} target="_blank" rel="noreferrer">
                    {dep.release.tag} ↗
                  </a>
                ) : null}{" "}
                · factory{" "}
                <a className="mono" href={`${dep.explorer}/contract/${dep.factory}`} target="_blank" rel="noreferrer">
                  {dep.factory.slice(0, 8)}…{dep.factory.slice(-5)}
                </a>
              </p>
            )}
          </div>
          <pre className={s.code}>
            <code>{SAMPLE}</code>
          </pre>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className={s.proofHead}>
            <div className={s.stack}>
              <p className="eyebrow">Stellar testnet{dep?.release ? ` · ${dep.release.tag}` : ""}</p>
              <h2 className={s.h2}>{t.proofStrip.title}</h2>
              <p className="lede">{t.proofStrip.lede}</p>
            </div>
            <Link href="/proof" className="btn">
              {t.proofStrip.more} →
            </Link>
          </div>
          <dl className={s.strip}>
            {strip.map(([v, label]) => (
              <div key={String(label)}>
                <dd>{v}</dd>
                <dt>{label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <p className="eyebrow">{t.limits.title}</p>
          <ul className={s.limits}>
            {t.limits.items.map((x, i) => (
              <li key={x}>
                <span className={s.num}>0{i + 1}</span>
                {x}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
