import { type Dict, en } from "./en";
import { es } from "./es";

export type Lang = "en" | "es";
export const LANGS: Lang[] = ["en", "es"];
export const dicts: Record<Lang, Dict> = { en, es };
export type { Dict };

/** Fill `{name}` placeholders. */
export function fmt(s: string, vars: Record<string, string | number | boolean | undefined> = {}): string {
  return s.replace(/\{(\w+)\}/g, (_, k: string) => (vars[k] === undefined ? `{${k}}` : String(vars[k])));
}
