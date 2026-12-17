/**
 * Authorization entries for the native clause path.
 *
 * A keeper calls Trustless Work's own `approve_milestone`, `release_milestone_funds` or
 * `dispute_milestone` with the Otorga account as the role address. Trustless Work asks the account
 * to authorize, and the account's `__check_auth` accepts `Proof::Rule` (no key material) when the
 * clause holds on its own state. The flow:
 *
 * 1. simulate in recording mode → the auth tree and a nonce for the account;
 * 2. `signWithRule` → signature = `Proof::Rule`, `signatureExpirationLedger` set;
 * 3. simulate again in enforcing mode → runs `__check_auth`, yields the real footprint;
 * 4. assemble, sign the envelope (any key: the keeper holds no role), submit.
 */
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";

/** `Proof::Rule` as the account's signature: a `#[contracttype]` unit variant = `Vec[Symbol("Rule")]`. */
export function ruleProof(): xdr.ScVal {
  return xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Rule")]);
}

function addressCredentials(c: xdr.SorobanCredentials): xdr.SorobanAddressCredentials | undefined {
  switch (c.type) {
    case "sorobanCredentialsAddress":
      return c.address;
    case "sorobanCredentialsAddressV2":
      return c.addressV2;
    default:
      return undefined;
  }
}

/**
 * Put `Proof::Rule` and an expiration ledger on every entry whose credentials name `account`;
 * other entries are returned unchanged. Works for classic and protocol-30 (address-bound)
 * address credentials.
 */
export function signWithRule(
  entries: xdr.SorobanAuthorizationEntry[],
  account: string,
  expirationLedger: number,
): xdr.SorobanAuthorizationEntry[] {
  return entries.map((e) => {
    const a = addressCredentials(e.credentials);
    if (!a || Address.fromScAddress(a.address).toString() !== account) return e;
    const signed = new xdr.SorobanAddressCredentials({
      address: a.address,
      nonce: a.nonce,
      signatureExpirationLedger: expirationLedger,
      signature: ruleProof(),
    });
    return new xdr.SorobanAuthorizationEntry({
      credentials:
        e.credentials.type === "sorobanCredentialsAddressV2"
          ? xdr.SorobanCredentials.sorobanCredentialsAddressV2(signed)
          : xdr.SorobanCredentials.sorobanCredentialsAddress(signed),
      rootInvocation: e.rootInvocation,
    });
  });
}

/** True when at least one entry is for `account` (the recording simulation found it). */
export function namesAccount(entries: xdr.SorobanAuthorizationEntry[], account: string): boolean {
  return entries.some((e) => {
    const a = addressCredentials(e.credentials);
    return !!a && Address.fromScAddress(a.address).toString() === account;
  });
}

const u32 = (n: number) => nativeToScVal(n, { type: "u32" });
const addr = (a: string) => new Address(a).toScVal();

/** Arguments of the Trustless Work V1 calls the native path makes, per build. */
export const twArgs = {
  approve: (i: number, account: string) => [u32(i), addr(account)],
  release: (i: number, account: string, feeAddress?: string) =>
    feeAddress ? [addr(account), addr(feeAddress), u32(i)] : [addr(account), u32(i)],
  dispute: (i: number, account: string) => [u32(i), addr(account)],
  extendTtl: (account: string, ledgers: number) => [addr(account), u32(ledgers)],
};
