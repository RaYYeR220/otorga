"use client";

import { useState } from "react";

import { explorerAddr, short } from "@/lib/format";

import s from "./bits.module.css";

/** An address with its explorer link and a copy button. */
export default function Addr({ addr, explorer, label, full }: { addr: string; explorer?: string; label?: string; full?: boolean }) {
  const [copied, setCopied] = useState(false);
  const text = full ? addr : short(addr, 6);
  return (
    <span className={s.addr}>
      {explorer ? (
        <a href={explorerAddr(explorer, addr)} target="_blank" rel="noreferrer" className="mono" title={addr}>
          {label ?? text}
        </a>
      ) : (
        <span className="mono" title={addr}>
          {label ?? text}
        </span>
      )}
      <button
        type="button"
        className={s.copy}
        aria-label={`Copy ${addr}`}
        onClick={() => {
          void navigator.clipboard?.writeText(addr).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          });
        }}
      >
        {copied ? "✓" : "⧉"}
      </button>
    </span>
  );
}
