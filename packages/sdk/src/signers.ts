import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";

/** Anything that can sign a Stellar transaction envelope for one G-account. */
export interface Signer {
  publicKey: string;
  signTransaction(xdr: string, opts?: { networkPassphrase?: string }): Promise<string>;
}

/** A local secret key (keepers, scripts, tests). */
export function keypairSigner(secret: string): Signer {
  const kp = Keypair.fromSecret(secret);
  return {
    publicKey: kp.publicKey(),
    async signTransaction(xdr, opts) {
      const tx = TransactionBuilder.fromXDR(xdr, opts?.networkPassphrase ?? Networks.TESTNET);
      tx.sign(kp);
      return tx.toXDR();
    },
  };
}

/** The part of a Cavos Kit Stellar wallet (`session.wallet("stellar")`) that Otorga needs. */
export interface CavosStellarWallet {
  address: string;
  signXdr(xdr: string): Promise<string>;
}

/**
 * A Cavos account (Google / Apple / email login, a classic G-account). Cavos signs the envelope
 * and any Soroban auth entries that name the account.
 */
export function cavosSigner(wallet: CavosStellarWallet): Signer {
  return {
    publicKey: wallet.address,
    signTransaction: (xdr) => wallet.signXdr(xdr),
  };
}
