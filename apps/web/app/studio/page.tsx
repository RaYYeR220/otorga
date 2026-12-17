import type { Metadata } from "next";

import { deployment } from "@/lib/data";
import { getDict } from "@/lib/i18n/server";
import { demoPublic } from "@/lib/server/otorga";

import StudioLoader from "./StudioLoader";
import s from "./studio.module.css";

export const metadata: Metadata = { title: "Studio" };

export default async function StudioPage() {
  const { t } = await getDict();
  const dep = deployment("testnet")!;
  const enabled = Boolean(process.env.NEXT_PUBLIC_CAVOS_APP_ID) && process.env.NEXT_PUBLIC_STUDIO !== "off";
  let arbiter = "";
  try {
    arbiter = demoPublic().arbiter;
  } catch {
    /* demo keys not configured: the user types an arbiter */
  }
  return (
    <div className="wrap">
      <header className={s.head}>
        <p className="eyebrow">Stellar testnet · Cavos</p>
        <h1 className={s.title}>{t.studio.title}</h1>
        <p className="lede">{t.studio.lede}</p>
      </header>
      {enabled ? (
        <StudioLoader t={{ ...t.studio, common: t.common, state: t.deal.state }} usdcIssuer={dep.usdc.issuer} factory={dep.factory} explorer={dep.explorer} demoArbiter={arbiter} />
      ) : (
        <p className={s.off}>{t.studio.disabled}</p>
      )}
    </div>
  );
}
