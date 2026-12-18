//! Local-value settlement against the Reflector FX oracle.
//!
//! A local-value milestone names the account itself as its Trustless Work receiver. At release
//! the account receives the milestone (minus the Trustless Work fee), pays the provider exactly the
//! local amount at the live rate, and sends the rest back to the client, in the same call. Nothing
//! stays in the account between transactions, except a client share whose transfer failed, which
//! anyone can then pay out with `claim()`.
use otorga_common::{DealTerms, LocalValue};
use soroban_sdk::{token, Address, Env};

use otorga_common::{TTL_EXTEND_TO, TTL_THRESHOLD};

use crate::{events, Error, Key};

pub mod reflector {
    soroban_sdk::contractimport!(file = "../fixtures/reflector_v7.wasm");
}

/// Prices older than this are refused (three oracle rounds).
pub const MAX_PRICE_AGE: u64 = 900;

/// The token amount (7 decimals, USD 1:1) owed for `lv` at the current Reflector rate.
/// Fails closed: no price, a non-positive price or a stale price stops the release.
pub fn owed(env: &Env, oracle: &Address, lv: &LocalValue) -> Result<i128, Error> {
    let r = reflector::Client::new(env, oracle);
    let p = r.lastprice(&reflector::Asset::Other(lv.currency.clone())).ok_or(Error::NoPrice)?;
    if p.price <= 0 {
        return Err(Error::BadPrice);
    }
    if env.ledger().timestamp().saturating_sub(p.timestamp) > MAX_PRICE_AGE {
        return Err(Error::StalePrice);
    }
    let scale = 10i128.checked_pow(r.decimals()).ok_or(Error::BadPrice)?;
    lv.amount.checked_mul(p.price).map(|v| v / scale).ok_or(Error::BadPrice)
}

/// Pay `min(owed, received)` to the provider and the rest to the client. The provider is paid
/// first and must succeed. If the client's transfer fails (missing trustline, frozen balance), the
/// provider's payout stands and the client's share is held for `claim()`.
pub fn split_and_pay(
    env: &Env,
    tk: &token::Client,
    me: &Address,
    terms: &DealTerms,
    owed: i128,
    received: i128,
) -> (i128, i128) {
    let to_provider = owed.min(received).max(0);
    let to_client = received - to_provider;
    if to_provider > 0 {
        tk.transfer(me, &terms.provider, &to_provider);
    }
    if to_client > 0 && tk.try_transfer(me, &terms.client, &to_client).is_err() {
        let held: i128 = env.storage().persistent().get(&Key::Owed).unwrap_or(0);
        env.storage().persistent().set(&Key::Owed, &(held + to_client));
        env.storage().persistent().extend_ttl(&Key::Owed, TTL_THRESHOLD, TTL_EXTEND_TO);
        events::Held { amount: to_client }.publish(env);
    }
    (to_provider, to_client)
}
