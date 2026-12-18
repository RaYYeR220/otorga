import "./buffer";

import { Otorga, OtorgaError, type TxResult } from "@otorga/sdk";
import { type Transaction, xdr } from "@stellar/stellar-sdk";

/**
 * The SDK client with one change: transactions go through /api/relay, which pays the testnet
 * gas with a fee-bump. The user's wallet still signs its own transaction (source, sequence and
 * auth); a Cavos account holds no XLM, so it could not pay the fee itself.
 */
export class RelayedOtorga extends Otorga {
  override async send(tx: Transaction): Promise<TxResult> {
    const signer = this.signer;
    if (!signer) throw new OtorgaError("this call sends a transaction: pass a signer");
    const signed = await signer.signTransaction(tx.toXDR(), { networkPassphrase: this.config.passphrase });
    const r = await fetch("/api/relay", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ xdr: signed }),
    });
    const j = (await r.json().catch(() => ({}))) as {
      hash?: string;
      link?: string;
      returnValue?: string;
      failed?: boolean;
      pending?: boolean;
      code?: number;
      message?: string;
      error?: string;
    };
    if (!r.ok || !j.hash) throw new OtorgaError(j.message ?? j.error ?? `relay: HTTP ${r.status}`);
    if (j.failed) throw new OtorgaError(`transaction failed${j.code ? ` (#${j.code})` : ""}: ${j.link}`, { code: j.code, hash: j.hash });
    if (j.pending) throw new OtorgaError(`transaction not confirmed yet: ${j.link}`, { hash: j.hash });
    return { hash: j.hash, link: j.link ?? this.txLink(j.hash), returnValue: j.returnValue ? xdr.ScVal.fromXDR(j.returnValue, "base64") : undefined };
  }
}
