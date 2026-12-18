"use client";

import { CavosProvider, useCavos } from "@cavos/kit/react";
import type { CavosStellar } from "@cavos/kit/stellar";
import type { ReactNode } from "react";

export const CAVOS_APP_ID = process.env.NEXT_PUBLIC_CAVOS_APP_ID ?? "";

/** Cavos embedded wallet (Google / email sign-in, classic G-account on Stellar testnet). */
export function CavosRoot({ children }: { children: ReactNode }) {
  return (
    <CavosProvider
      config={{
        appId: CAVOS_APP_ID,
        chains: ["stellar"],
        defaultChain: "stellar",
        network: "testnet",
        appSalt: "otorga",
        socialRecovery: true,
        deviceApproval: "enclave",
      }}
      modal={{ appName: "Otorga", providers: ["google", "email"], theme: "dark", primaryColor: "#ff5a32", backgroundColor: "#0e100e", radius: 2 }}
    >
      {children}
    </CavosProvider>
  );
}

/** The Cavos context with the Stellar wallet narrowed. */
export function useStellar() {
  const c = useCavos();
  const stellar = c.wallet && "signXdr" in c.wallet ? (c.wallet as CavosStellar) : null;
  return { ...c, stellar };
}
