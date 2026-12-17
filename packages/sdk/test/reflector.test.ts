import { describe, expect, it } from "vitest";

import { MAX_PRICE_AGE, isStale, localToToken, otherAsset, split } from "../src/reflector.js";

describe("local value", () => {
  it("matches the on-chain settlement (R$5.00 at 0.17480497437738 → 0.8740248 USDC)", () => {
    // live testnet run, deployments/testnet-runs.json
    expect(localToToken(50_000_000n, 17_480_497_437_738n, 14)).toBe(8_740_248n);
  });

  it("prices gold", () => {
    // 0.01 oz at 2,650 USD/oz
    expect(localToToken(100_000n, 2_650n * 10n ** 14n, 14)).toBe(265_000_000n);
  });

  it("refuses a non-positive price", () => {
    expect(() => localToToken(1n, 0n, 14)).toThrow();
  });

  it("splits like the account: min(owed, received) to the provider, the rest to the client", () => {
    expect(split(18_0000000n, 24_9250000n)).toEqual({ toProvider: 18_0000000n, toClient: 6_9250000n });
    expect(split(36_0000000n, 24_9250000n)).toEqual({ toProvider: 24_9250000n, toClient: 0n });
  });

  it("treats a price as stale after three rounds", () => {
    expect(isStale(1_000, 1_000 + MAX_PRICE_AGE)).toBe(false);
    expect(isStale(1_000, 1_001 + MAX_PRICE_AGE)).toBe(true);
  });

  it("asks Reflector for Asset::Other(symbol)", () => {
    expect(otherAsset("BRL").toXDR("base64")).toBe("AAAAEAAAAAEAAAACAAAADwAAAAVPdGhlcgAAAAAAAA8AAAADQlJMAA==");
  });
});
