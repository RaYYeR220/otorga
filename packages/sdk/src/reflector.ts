/** Reflector FX oracle reads and the local-value math the account uses on-chain. */
import { xdr } from "@stellar/stellar-sdk";

/** The account refuses prices older than this (three oracle rounds). */
export const MAX_PRICE_AGE = 900;

export interface Quote {
  currency: string;
  /** Local amount (7 decimals). */
  amount: bigint;
  /** Token owed at this rate (7 decimals, USD 1:1). */
  usdc: bigint;
  /** USD per unit, `decimals` decimals. */
  price: bigint;
  decimals: number;
  /** Oracle round, unix seconds. */
  timestamp: number;
  /** Would the account refuse this price at `now`? */
  stale: boolean;
}

/** `amount × price / 10^decimals`, truncated, exactly like the account. */
export function localToToken(amount: bigint, price: bigint, decimals: number): bigint {
  if (price <= 0n) throw new Error("price must be positive");
  return (amount * price) / 10n ** BigInt(decimals);
}

export function isStale(timestamp: number, now: number): boolean {
  return now - timestamp > MAX_PRICE_AGE;
}

/** Reflector `Asset::Other(symbol)`. */
export function otherAsset(symbol: string): xdr.ScVal {
  return xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), xdr.ScVal.scvSymbol(symbol)]);
}

/**
 * What the provider gets and what goes back to the client when a local-value milestone settles:
 * `min(owed, received)` and the rest.
 */
export function split(owed: bigint, received: bigint): { toProvider: bigint; toClient: bigint } {
  const toProvider = owed < received ? (owed > 0n ? owed : 0n) : received;
  return { toProvider, toClient: received - toProvider };
}
