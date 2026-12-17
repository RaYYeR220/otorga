/**
 * Landing hero. Kept apart from the rest of the page so the art direction can replace it whole:
 * it only needs the copy below and the two links.
 */
import Link from "next/link";

import { REPO } from "@/lib/data";
import type { Dict } from "@/lib/i18n";

import s from "./Hero.module.css";

export default function Hero({ t }: { t: Dict }) {
  return (
    <section className={s.hero}>
      <div className={`wrap ${s.grid}`}>
        <div className={s.copy}>
          <p className="eyebrow">{t.hero.kicker}</p>
          <h1 className={s.title}>{t.hero.title}</h1>
          <p className={s.lede}>{t.hero.lede}</p>
          <div className={s.ctas}>
            <Link href="/try" className="btn btnPrimary">
              {t.hero.try}
            </Link>
            <a href={REPO} className="btn" target="_blank" rel="noreferrer">
              {t.hero.code}
            </a>
          </div>
        </div>
        <figure className={s.figure} aria-hidden>
          <div className={s.track}>
            <span className={s.node}>submit</span>
            <span className={s.silence} />
            <span className={`${s.node} ${s.fire}`}>release</span>
          </div>
          <figcaption className={s.proverb}>
            <span lang="es">{t.proverb.es}</span>
            <span lang="tr">{t.proverb.tr}</span>
            <span lang="en">{t.proverb.en}</span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
