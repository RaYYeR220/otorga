import type { Metadata } from "next";

import { type Net, deployment, isNet, liveNetworks, recordedFor } from "@/lib/data";
import { fmt } from "@/lib/i18n";
import { getDict } from "@/lib/i18n/server";
import { loadDeal } from "@/lib/server/otorga";
import type { DealJson } from "@/lib/types";

import DealLive from "./DealLive";
import s from "./deal.module.css";

export const metadata: Metadata = { title: "Deal" };

export default async function DealPage(props: { params: Promise<{ account: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { account } = await props.params;
  const q = await props.searchParams;
  const { t } = await getDict();
  const net: Net = isNet(q.network) && liveNetworks.includes(q.network) ? q.network : "testnet";
  const as = q.as === "provider" || q.as === "client" ? q.as : undefined;
  let deal: DealJson | null = null;
  if (/^C[A-Z2-7]{55}$/.test(account)) {
    try {
      deal = await loadDeal(net, account);
    } catch {
      deal = null;
    }
  }
  if (!deal) {
    return (
      <div className="wrap">
        <div className={s.missing}>
          <h1>{t.deal.title}</h1>
          <p className="mono">{account}</p>
          <p>{fmt(t.deal.notFound, { network: t.net[net] })}</p>
        </div>
      </div>
    );
  }
  const dep = deployment(net)!;
  return (
    <DealLive
      initial={deal}
      t={{ ...t.deal, try: t.try, steps: t.steps, common: t.common, studio: t.studio }}
      recorded={recordedFor(account)}
      as={as}
      twFee={typeof dep.lineage === "object" ? dep.lineage.Testnet : undefined}
      cavos={Boolean(process.env.NEXT_PUBLIC_CAVOS_APP_ID) && process.env.NEXT_PUBLIC_STUDIO !== "off" && net === "testnet"}
      keeper={net === "testnet" && Boolean(process.env.TRY_ARBITER_SECRET)}
    />
  );
}
