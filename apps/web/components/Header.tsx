import Link from "next/link";

import { REPO, liveNetworks } from "@/lib/data";
import type { Dict, Lang } from "@/lib/i18n";

import LangSwitch from "./LangSwitch";
import s from "./chrome.module.css";

export default function Header({ lang, t }: { lang: Lang; t: Dict }) {
  return (
    <header className={s.header}>
      <div className={`wrap ${s.bar}`}>
        <Link href="/" className={s.mark} aria-label="Otorga">
          <span className={s.glyph} aria-hidden />
          Otorga
        </Link>
        <nav className={s.nav} aria-label="Main">
          <Link href="/#how">{t.nav.how}</Link>
          <Link href="/try">{t.nav.try}</Link>
          <Link href="/proof">{t.nav.proof}</Link>
          <Link href="/studio">{t.nav.studio}</Link>
          <a href={REPO} rel="noreferrer" target="_blank">
            {t.nav.code}
          </a>
        </nav>
        <div className={s.side}>
          {liveNetworks.map((n) => (
            <span key={n} className="badge" data-tone={n === "mainnet" ? "accent" : undefined} title={`Otorga is deployed on Stellar ${n}`}>
              <span className="dot" aria-hidden />
              {t.net[n]}
            </span>
          ))}
          <LangSwitch lang={lang} />
        </div>
      </div>
    </header>
  );
}
