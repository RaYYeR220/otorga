// Live testnet: one silence-path deal end to end through the SDK.
//   OTORGA_LIVE=1 pnpm --filter @otorga/sdk test
// Secrets: OTORGA_CLIENT_SECRET / OTORGA_PROVIDER_SECRET / OTORGA_KEEPER_SECRET, or the stellar-cli
// identities otorga-t-client / otorga-t-provider / otorga-t-keeper. The client needs testnet USDC
// and the provider a USDC trustline. Tx hashes go to deployments/testnet-runs.json under "sdk".
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

import { Address, scValToNative } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";

import { Otorga, keypairSigner } from "../src/index.js";

const live = process.env.OTORGA_LIVE === "1";

function secret(env: string, alias: string): string {
  return process.env[env] ?? execFileSync("stellar", ["keys", "secret", alias], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

describe.runIf(live)("testnet, live", () => {
  it("silence: submit, stay quiet, keeper releases through Trustless Work", { timeout: 300_000 }, async () => {
    const client = new Otorga({ network: "testnet", signer: keypairSigner(secret("OTORGA_CLIENT_SECRET", "otorga-t-client")) });
    const provider = new Otorga({ network: "testnet", signer: keypairSigner(secret("OTORGA_PROVIDER_SECRET", "otorga-t-provider")) });
    const keeper = new Otorga({ network: "testnet", signer: keypairSigner(secret("OTORGA_KEEPER_SECRET", "otorga-t-keeper")) });
    const steps: { step: string; hash: string; link: string; expect?: { account: string; delta: string }[] }[] = [];
    const note = (step: string, r: { hash: string; link: string }, expect?: { account: string; delta: string }[]) =>
      steps.push({ step, hash: r.hash, link: r.link, ...(expect ? { expect } : {}) });
    const usdc = async (a: string) =>
      BigInt(scValToNative(await keeper.read(keeper.config.usdc.contract, "balance", [new Address(a).toScVal()])));

    const amount = 2_000_000n; // 0.2 USDC
    const deal = await client.createDeal({
      title: "Otorga SDK live test",
      provider: provider.signer!.publicKey,
      arbiter: keeper.signer!.publicKey,
      milestones: [{ amount, reviewSecs: 20, deadline: Math.floor(Date.now() / 1000) + 3_600, settlement: { kind: "token" } }],
    });
    note("createDeal", deal);
    note("fund", await client.fund(deal, amount));
    note("submit(0)", await provider.submit(deal, 0, "ipfs://otorga-sdk-live"));

    // inside the window the account refuses the keeper
    await expect(keeper.fireNative(deal, 0)).rejects.toMatchObject({ code: 105, reason: "WindowOpen" });
    expect(await keeper.due(deal.account)).toEqual([]);

    const { milestones } = await keeper.getDeal(deal.account);
    const wait = milestones[0].state.submittedAt + 20 - Math.floor(Date.now() / 1000) + 7;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait * 1000));
    expect(await keeper.due(deal.account)).toEqual([{ i: 0, action: "Release" }]);

    const before = await usdc(provider.signer!.publicKey);
    const fired = await keeper.fireNative(deal, 0);
    note("keeper -> TW approve_milestone(0), Proof::Rule", fired.approve!);
    const net = amount - (amount * 30n) / 10_000n;
    note("keeper -> TW release_milestone_funds(0), Proof::Rule", fired.release, [
      { account: provider.signer!.publicKey, delta: String(net) },
      { account: keeper.twFeeAddress!, delta: String(amount - net) },
    ]);
    expect((await usdc(provider.signer!.publicKey)) - before).toBe(net);

    const view = await keeper.getDeal(deal.account);
    expect(view.milestones[0].state.released).toBe(true);
    expect(view.milestones[0].escrow.released).toBe(true);
    expect(view.escrowBalance).toBe(0n);

    const file = new URL("../../../deployments/testnet-runs.json", import.meta.url);
    const all = JSON.parse(readFileSync(file, "utf8"));
    (all.sdk ??= []).push({ ranAt: new Date().toISOString(), factory: keeper.config.factory, deal: { account: deal.account, referee: deal.referee, escrow: deal.escrow }, steps });
    writeFileSync(file, JSON.stringify(all, null, 2) + "\n");
  });
});
