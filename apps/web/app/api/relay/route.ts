/**
 * Pays the gas for Studio transactions on testnet. A Cavos account holds no XLM: the user's
 * wallet signs the transaction (its own source, sequence and auth), and this route wraps it in a
 * fee-bump paid by the demo keeper, submits it and returns the result. Only Otorga calls pass.
 */
import { FeeBumpTransaction, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";

import { deployment } from "@/lib/data";
import { jsonError, jsonOk } from "@/lib/server/http";
import { demo, demoKeypair } from "@/lib/server/otorga";
import { serial } from "@/lib/server/queue";
import { allow, ipOf } from "@/lib/server/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 120;

const ALLOWED = new Set(["create_deal", "fund_escrow", "submit", "approve", "dispute", "fire", "expire"]);
const MAX_FEE = 100_000_000n; // 10 XLM

export async function POST(req: Request) {
  const lim = allow(`relay:${ipOf(req)}`, 30, 10 * 60_000);
  if (!lim.ok) return jsonOk({ error: "rate", message: `Try again in ${lim.retryIn}s.` }, { status: 429 });
  try {
    const { xdr } = (await req.json()) as { xdr?: string };
    const dep = deployment("testnet")!;
    if (typeof xdr !== "string" || xdr.length > 20_000) return jsonOk({ error: "bad request" }, { status: 400 });
    const inner = TransactionBuilder.fromXDR(xdr, dep.passphrase);
    if (inner instanceof FeeBumpTransaction || !(inner instanceof Transaction)) return jsonOk({ error: "send the inner transaction" }, { status: 400 });
    if (inner.operations.length !== 1) return jsonOk({ error: "one operation" }, { status: 400 });
    const op = inner.operations[0] as Operation.InvokeHostFunction;
    const fn = op.type === "invokeHostFunction" && op.func.type === "hostFunctionTypeInvokeContract" ? op.func.invokeContract : undefined;
    const name = fn ? fn.functionName.toString() : "";
    if (!fn || !ALLOWED.has(name)) return jsonOk({ error: `not an Otorga call (${name || op.type})` }, { status: 400 });
    if (BigInt(inner.fee) > MAX_FEE) return jsonOk({ error: "fee too high" }, { status: 400 });
    if (!inner.signatures.length) return jsonOk({ error: "unsigned" }, { status: 400 });

    const o = demo().keeper;
    const kp = demoKeypair("keeper");
    const env = inner.toEnvelope();
    const ext = env.type === "envelopeTypeTx" ? env.v1.tx.ext : undefined;
    const resourceFee = ext?.type === "sorobanData" ? BigInt(ext.sorobanData.resourceFee) : 0n;
    const inclusion = (BigInt(inner.fee) - resourceFee) / BigInt(inner.operations.length);
    const base = (inclusion > 100n ? inclusion : 100n).toString();
    const result = await serial(kp.publicKey(), async () => {
      const bump = TransactionBuilder.buildFeeBumpTransaction(kp, base, inner, dep.passphrase);
      bump.sign(kp);
      const sent = await o.server.sendTransaction(bump);
      if (sent.status === "ERROR") throw new Error(`rejected: ${JSON.stringify(sent.errorResult, (_, v) => (typeof v === "bigint" ? v.toString() : v)).slice(0, 300)}`);
      for (let i = 0; i < 60; i++) {
        const got = await o.server.getTransaction(sent.hash);
        if (got.status === "SUCCESS") return { hash: sent.hash, returnValue: got.returnValue?.toXDR("base64") };
        if (got.status === "FAILED") {
          const diag = JSON.stringify(got.diagnosticEventsXdr ?? [], (_, v) => (typeof v === "bigint" ? v.toString() : v));
          const code = diag.match(/Error\(Contract, #(\d+)\)/)?.[1];
          return { hash: sent.hash, failed: true, code: code ? Number(code) : undefined };
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      return { hash: sent.hash, pending: true };
    });
    return jsonOk({ ...result, link: o.txLink(result.hash) });
  } catch (e) {
    return jsonError(e);
  }
}
