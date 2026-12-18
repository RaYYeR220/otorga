"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import type { Lang } from "@/lib/i18n";

import s from "./chrome.module.css";

export default function LangSwitch({ lang }: { lang: Lang }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (l: Lang) => {
    document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=lax`;
    start(() => router.refresh());
  };
  return (
    <div className={s.lang} role="group" aria-label="Language" data-pending={pending || undefined}>
      {(["en", "es"] as const).map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} onClick={() => set(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
