import { readFileSync } from "node:fs";

import { Keypair, Networks, TransactionBuilder, Account, Operation } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";

import { contractErrorCode } from "../src/errors.js";
import { networks } from "../src/networks.js";
import { cavosSigner, keypairSigner } from "../src/signers.js";

describe("networks", () => {
  it("testnet matches deployments/testnet.json", () => {
    const dep = JSON.parse(readFileSync(new URL("../../../deployments/testnet.json", import.meta.url), "utf8"));
    const t = networks.testnet;
    expect(t.factory).toBe(dep.factory);
    expect(t.wasm).toEqual(dep.wasm);
    expect(t.lineage).toEqual(dep.lineage);
    expect(t.usdc).toEqual(dep.usdc);
    expect(t.reflectorFx).toBe(dep.reflectorFx);
    expect(t.passphrase).toBe(dep.passphrase);
  });

  it("mainnet matches deployments/mainnet.json", () => {
    const dep = JSON.parse(readFileSync(new URL("../../../deployments/mainnet.json", import.meta.url), "utf8"));
    const m = networks.mainnet;
    expect(m.factory).toBe(dep.factory);
    expect(m.wasm).toEqual(dep.wasm);
    expect(m.lineage).toBe("Mainnet");
    expect(m.usdc).toEqual(dep.usdc);
    expect(m.reflectorFx).toBe(dep.reflectorFx);
  });
});

describe("errors", () => {
  it("prefers the account's own auth error", () => {
    const text = `HostError: Error(Auth, InvalidAction)
      [diag] "failed account authentication with error", CAAAA…, Error(Contract, #105)`;
    expect(contractErrorCode(text)).toBe(105);
    const events = `[{"data":["failed account authentication with error"},{"address":"C…"},{"error":{"contract":117}}]}]`;
    expect(contractErrorCode(events)).toBe(117);
    expect(contractErrorCode("HostError: Error(Contract, #32)")).toBe(32);
    expect(contractErrorCode('[{"topics":[{"error":{"contract":122}}]}]')).toBe(122);
    expect(contractErrorCode("nothing here")).toBeUndefined();
  });
});

describe("signers", () => {
  const tx = (source: string) =>
    new TransactionBuilder(new Account(source, "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.bumpSequence({ bumpTo: "2" }))
      .setTimeout(30)
      .build();

  it("keypairSigner signs the envelope", async () => {
    const kp = Keypair.random();
    const s = keypairSigner(kp.secret());
    expect(s.publicKey).toBe(kp.publicKey());
    const signed = TransactionBuilder.fromXDR(await s.signTransaction(tx(kp.publicKey()).toXDR(), { networkPassphrase: Networks.TESTNET }), Networks.TESTNET);
    expect(signed.signatures).toHaveLength(1);
    expect(kp.verify(signed.hash(), Buffer.from(signed.signatures[0].signature.value))).toBe(true);
  });

  it("cavosSigner hands the XDR to the Cavos wallet", async () => {
    const kp = Keypair.random();
    const seen: string[] = [];
    const wallet = { address: kp.publicKey(), signXdr: async (x: string) => (seen.push(x), `signed:${x.length}`) };
    const s = cavosSigner(wallet);
    const x = tx(kp.publicKey()).toXDR();
    expect(s.publicKey).toBe(kp.publicKey());
    expect(await s.signTransaction(x)).toBe(`signed:${x.length}`);
    expect(seen).toEqual([x]);
  });
});
