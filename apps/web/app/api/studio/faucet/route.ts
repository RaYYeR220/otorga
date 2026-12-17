/** Testnet USDC for a Studio account: the demo keeper buys it on the testnet DEX for the user. */
import { Asset, Horizon, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

import { deployment } from "@/lib/data";
import { isG, jsonError, jsonOk } from "@/lib/server/http";
import { demo } from "@/lib/server/otorga";
import { serial } from "@/lib/server/queue";
import { allow, ipOf } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 60;

const AMOUNT = "5.0000000";

export async function POST(req: Request) {
  try {
    const { address } = (await req.json()) as { address?: string };
    if (!isG(address)) return jsonOk({ error: "bad address" }, { status: 400 });
    const ip = allow(`faucet:${ipOf(req)}`, 3, 60 * 60_000);
    const addr = allow(`faucet:${address}`, 2, 24 * 60 * 60_000);
    if (!ip.ok || !addr.ok) return jsonOk({ error: "rate", message: "This account already got test USDC today." }, { status: 429 });
    const dep = deployment("testnet")!;
    const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
    const acc = await horizon.loadAccount(address).catch(() => null);
    if (!acc) return jsonOk({ error: "no account", message: "Create the account first." }, { status: 409 });
    const trusts = acc.balances.some((b) => "asset_code" in b && b.asset_code === "USDC" && b.asset_issuer === dep.usdc.issuer);
    if (!trusts) return jsonOk({ error: "no trustline", message: "Add the USDC trustline first." }, { status: 409 });
    const o = demo().keeper;
    const hash = await serial(o.signer!.publicKey, async () => {
      const tx = new TransactionBuilder(await o.sourceAccount(), { fee: "10000", networkPassphrase: dep.passphrase })
        .addOperation(
          Operation.pathPaymentStrictReceive({
            sendAsset: Asset.native(),
            sendMax: "200",
            destination: address,
            destAsset: new Asset("USDC", dep.usdc.issuer),
            destAmount: AMOUNT,
            path: [],
          }),
        )
        .setTimeout(120)
        .build();
      return (await o.send(tx)).hash;
    });
    return jsonOk({ hash, link: o.txLink(hash), amount: AMOUNT });
  } catch (e) {
    return jsonError(e);
  }
}
