import { Address, Keypair, StrKey, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";

import { namesAccount, ruleProof, signWithRule, twArgs } from "../src/auth.js";

const ACCOUNT = StrKey.encodeContract(Buffer.alloc(32, 7));
const ESCROW = StrKey.encodeContract(Buffer.alloc(32, 9));
const OTHER = Keypair.random().publicKey();

/** An entry the way a recording simulation returns it: no signature, expiration 0. */
function recorded(address: string, v2: boolean): xdr.SorobanAuthorizationEntry {
  const creds = new xdr.SorobanAddressCredentials({
    address: new Address(address).toScAddress(),
    nonce: 123456789n,
    signatureExpirationLedger: 0,
    signature: xdr.ScVal.scvVoid(),
  });
  return new xdr.SorobanAuthorizationEntry({
    credentials: v2
      ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(creds)
      : xdr.SorobanCredentials.sorobanCredentialsAddress(creds),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address(ESCROW).toScAddress(),
          functionName: "approve_milestone",
          args: twArgs.approve(0, ACCOUNT),
        }),
      ),
      subInvocations: [],
    }),
  });
}

describe("Proof::Rule", () => {
  it("encodes as the unit variant Vec[Symbol(Rule)]", () => {
    expect(ruleProof().toXDR("base64")).toBe("AAAAEAAAAAEAAAABAAAADwAAAARSdWxl");
  });
});

describe("signWithRule", () => {
  for (const v2 of [true, false]) {
    it(`signs the account's entry (${v2 ? "address-bound v2" : "classic"} credentials) and round-trips`, () => {
      const [signed] = signWithRule([recorded(ACCOUNT, v2)], ACCOUNT, 5_000_123);
      const back = xdr.SorobanAuthorizationEntry.fromXDR(signed.toXDR("base64"), "base64");
      const c = v2 ? back.credentials.addressV2 : back.credentials.address;
      expect(back.credentials.type).toBe(v2 ? "sorobanCredentialsAddressV2" : "sorobanCredentialsAddress");
      expect(Address.fromScAddress(c!.address).toString()).toBe(ACCOUNT);
      expect(BigInt(c!.nonce)).toBe(123456789n);
      expect(c!.signatureExpirationLedger).toBe(5_000_123);
      expect(xdr.ScVal.fromXDR(ruleProof().toXDR("base64"), "base64")).toEqual(c!.signature);
      expect(String(back.rootInvocation.function.contractFn.functionName)).toBe("approve_milestone");
    });
  }

  it("leaves other addresses' entries alone", () => {
    const other = recorded(OTHER, true);
    const out = signWithRule([other, recorded(ACCOUNT, true)], ACCOUNT, 10);
    expect(out[0]).toBe(other);
    expect(out[1]).not.toBe(other);
    expect(namesAccount(out, ACCOUNT)).toBe(true);
    expect(namesAccount([other], ACCOUNT)).toBe(false);
  });
});

describe("Trustless Work arguments", () => {
  it("passes the fee address only on the testnet build", () => {
    expect(twArgs.release(2, ACCOUNT, OTHER)).toHaveLength(3);
    expect(twArgs.release(2, ACCOUNT)).toHaveLength(2);
    expect(twArgs.dispute(1, ACCOUNT)[0].toXDR("base64")).toBe(xdr.ScVal.scvU32(1).toXDR("base64"));
  });
});
