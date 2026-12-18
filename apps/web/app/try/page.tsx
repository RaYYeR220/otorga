import type { Metadata } from "next";

import { deployment } from "@/lib/data";
import { getDict } from "@/lib/i18n/server";

import TryClient from "./TryClient";

export const metadata: Metadata = { title: "Try it" };

export default async function TryPage() {
  const { t } = await getDict();
  const dep = deployment("testnet")!;
  const configured = Boolean(process.env.TRY_CLIENT_SECRET && process.env.TRY_PROVIDER_SECRET && process.env.TRY_ARBITER_SECRET);
  return (
    <TryClient
      t={{ ...t.try, steps: t.steps, state: t.deal.state, common: t.common }}
      explorer={dep.explorer}
      twFee={typeof dep.lineage === "object" ? dep.lineage.Testnet : undefined}
      configured={configured}
    />
  );
}
