import Link from "next/link";

import { REPO, liveNetworks } from "@/lib/data";
import type { Dict, Lang } from "@/lib/i18n";

import LangSwitch from "./LangSwitch";
import s from "./chrome.module.css";

export function Mark() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <g fill="currentColor">
        <circle cx="4" cy="10" r="1.4" />
        <circle cx="16" cy="10" r="1.4" />
        <circle cx="10" cy="4" r="1.4" />
        <circle cx="10" cy="16" r="1.4" />
        <circle cx="5.8" cy="5.8" r="1.4" />
        <circle cx="14.2" cy="14.2" r="1.4" />
        <circle cx="5.8" cy="14.2" r="1.4" />
      </g>
      <circle cx="14.2" cy="5.8" r="1.6" fill="#ff5a32" />
    </svg>
  );
}

export default function Header({ lang, t }: { lang: Lang; t: Dict }) {
  return (
    <header className={s.header}>
      <div className={`wrap ${s.bar}`}>
        <Link href="/" className={s.mark} aria-label="Otorga, home">
          <Mark />
          Otorga
        </Link>
        <nav className={s.nav} aria-label="Main">
          <Link href="/#how">{t.nav.how}</Link>
          <Link href="/proof">{t.nav.proof}</Link>
          <Link href="/studio">{t.nav.studio}</Link>
          <a href={REPO} rel="noreferrer" target="_blank">
            {t.nav.code}
          </a>
        </nav>
        <div className={s.side}>
          {liveNetworks.map((n) => (
            <span key={n} className={s.net} title={`Otorga is deployed on Stellar ${n}`}>
              <i aria-hidden />
              {t.net[n]}
            </span>
          ))}
          <LangSwitch lang={lang} />
          <Link href="/try" className={s.try}>
            {t.nav.try}
          </Link>
        </div>
      </div>
    </header>
  );
}
