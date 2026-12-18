import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, JetBrains_Mono } from "next/font/google";

import Footer from "@/components/Footer";
import Header from "@/components/Header";
import { dicts } from "@/lib/i18n";
import { getDict } from "@/lib/i18n/server";

import "./globals.css";

const sans = Hanken_Grotesk({ subsets: ["latin", "latin-ext"], weight: ["300", "400", "500"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin", "latin-ext"], weight: ["400", "500"], variable: "--font-code", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDict();
  return {
    title: { default: t.meta.title, template: "%s · Otorga" },
    description: t.meta.description,
    openGraph: { title: dicts.en.meta.title, description: dicts.en.meta.description, type: "website" },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0a0b0a" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { lang, t } = await getDict();
  return (
    <html lang={lang} className={`${sans.variable} ${mono.variable}`}>
      <body>
        <Header lang={lang} t={t} />
        <main>{children}</main>
        <Footer t={t} />
      </body>
    </html>
  );
}
