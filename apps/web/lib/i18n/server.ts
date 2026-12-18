import { cookies, headers } from "next/headers";

import { type Dict, type Lang, dicts } from ".";

export async function getLang(): Promise<Lang> {
  const c = (await cookies()).get("lang")?.value;
  if (c === "en" || c === "es") return c;
  const accept = (await headers()).get("accept-language") ?? "";
  return /^es\b/i.test(accept.trim()) ? "es" : "en";
}

export async function getDict(): Promise<{ lang: Lang; t: Dict }> {
  const lang = await getLang();
  return { lang, t: dicts[lang] };
}
