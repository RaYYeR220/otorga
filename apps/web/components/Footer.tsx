import Link from "next/link";

import { REPO } from "@/lib/data";
import type { Dict } from "@/lib/i18n";

import s from "./chrome.module.css";

export default function Footer({ t }: { t: Dict }) {
  return (
    <footer className={s.footer}>
      <div className={`wrap ${s.foot}`}>
        <p className={s.proverb}>
          <span lang="es">{t.proverb.es}</span>
          <span lang="tr">{t.proverb.tr}</span>
          <span lang="en">{t.proverb.en}</span>
        </p>
        <div className={s.footLinks}>
          <span>{t.footer.built}</span>
          <Link href="/try">{t.nav.try}</Link>
          <Link href="/proof">{t.nav.proof}</Link>
          <Link href="/studio">{t.nav.studio}</Link>
          <a href={REPO} target="_blank" rel="noreferrer">
            {t.footer.repo}
          </a>
          <span>{t.footer.license}</span>
        </div>
      </div>
    </footer>
  );
}
