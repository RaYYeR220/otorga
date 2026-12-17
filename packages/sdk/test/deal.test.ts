import { Keypair, StrKey, contract } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";

import { type DealTerms, termsFromNative, termsToNative } from "../src/deal.js";
import { ACCOUNT_SPEC, FACTORY_SPEC } from "../src/specs.js";

const g = () => Keypair.random().publicKey();
const c = (b: number) => StrKey.encodeContract(Buffer.alloc(32, b));

const terms: DealTerms = {
  title: "Logo for Café Valparaíso",
  client: g(),
  provider: g(),
  token: c(1),
  milestones: [
    { amount: 100_0000000n, reviewSecs: 259_200, deadline: 1_800_000_000, settlement: { kind: "token" } },
    { amount: 25_0000000n, reviewSecs: 60, deadline: 0, settlement: { kind: "local", currency: "BRL", amount: 100_0000000n } },
  ],
  arbiter: g(),
  reflector: c(2),
};

describe("deal terms", () => {
  it("encode for the factory and decode from the account unchanged", () => {
    const factory = new contract.Spec(FACTORY_SPEC);
    const account = new contract.Spec(ACCOUNT_SPEC);
    const [, scTerms] = factory.funcArgsToScVals("create_deal", {
      creator: g(),
      terms: termsToNative(terms),
      salt: Buffer.alloc(32, 3),
    });
    const back = termsFromNative(account.funcResToNative("terms", scTerms) as never);
    expect(back).toEqual(terms);
  });

  it("refuse a milestone without settlement", () => {
    const factory = new contract.Spec(FACTORY_SPEC);
    const bad = termsToNative(terms) as unknown as { milestones: { settlement?: unknown }[] };
    delete bad.milestones[0].settlement;
    expect(() => factory.funcArgsToScVals("create_deal", { creator: g(), terms: bad, salt: Buffer.alloc(32) })).toThrow();
  });
});
