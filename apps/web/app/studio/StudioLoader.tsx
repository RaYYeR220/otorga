"use client";

import dynamic from "next/dynamic";

import type { StudioProps } from "./StudioApp";

// Cavos and the Stellar SDK only load in the browser, and only on this page.
const StudioApp = dynamic(() => import("./StudioApp"), { ssr: false, loading: () => <p style={{ color: "var(--ink-3)" }}>…</p> });

export default function StudioLoader(props: StudioProps) {
  return <StudioApp {...props} />;
}
