// Fetch the SEP-55 release wasms of a tag from GitHub and check them against the release's SHA256SUMS.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

export const REPO = "RaYYeR220/otorga";
export const CONTRACTS = ["otorga_account", "otorga_referee", "otorga_factory"];

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function get(url) {
  const r = await fetch(url, { redirect: "follow" });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

/** SHA256SUMS of a release: `{ "otorga_account_v0.1.0.wasm": "ddeb…" }`. */
export async function releaseSums(tag, repo = REPO) {
  const text = (await get(`https://github.com/${repo}/releases/download/${tag}/SHA256SUMS`)).toString("utf8");
  return Object.fromEntries(
    text.trim().split("\n").map((l) => {
      const [hash, file] = l.trim().split(/\s+/);
      return [file, hash];
    }),
  );
}

/**
 * Download every contract wasm of `tag` into `dir`, refuse any byte that does not match the
 * release's SHA256SUMS. Returns `{ otorga_account: { file, path, hash }, … }`.
 */
export async function fetchRelease(tag, dir, repo = REPO) {
  const sums = await releaseSums(tag, repo);
  mkdirSync(dir, { recursive: true });
  const out = {};
  for (const name of CONTRACTS) {
    const file = Object.keys(sums).find((f) => f.startsWith(`${name}_v`) && f.endsWith(".wasm"));
    if (!file) throw new Error(`${tag}: no ${name} wasm in SHA256SUMS`);
    const bytes = await get(`https://github.com/${repo}/releases/download/${tag}/${file}`);
    const hash = sha256(bytes);
    if (hash !== sums[file]) throw new Error(`${file}: sha256 ${hash} != release ${sums[file]}`);
    const path = `${dir}/${file}`;
    writeFileSync(path, bytes);
    out[name] = { file, path, hash };
  }
  return out;
}
