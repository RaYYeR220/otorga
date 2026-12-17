const HORIZON = "https://horizon-testnet.stellar.org";

export interface AccountInfo {
  exists: boolean;
  trustsUsdc: boolean;
  usdc: string;
  xlm: string;
}

/** Classic account state from Horizon (testnet). */
export async function accountInfo(address: string, usdcIssuer: string): Promise<AccountInfo> {
  const r = await fetch(`${HORIZON}/accounts/${address}`, { cache: "no-store" });
  if (r.status === 404) return { exists: false, trustsUsdc: false, usdc: "0", xlm: "0" };
  if (!r.ok) throw new Error(`Horizon: HTTP ${r.status}`);
  const j = (await r.json()) as { balances: { asset_type: string; asset_code?: string; asset_issuer?: string; balance: string }[] };
  const usdc = j.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === usdcIssuer);
  const xlm = j.balances.find((b) => b.asset_type === "native");
  return { exists: true, trustsUsdc: !!usdc, usdc: usdc?.balance ?? "0", xlm: xlm?.balance ?? "0" };
}
