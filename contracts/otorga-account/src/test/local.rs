//! Local-value settlement on the real Reflector v7 wasm: the provider gets the exact local amount
//! at the live rate, the client gets the rest of the milestone, in the same transaction.
use otorga_common::MilestoneTerms;
use soroban_sdk::{vec, Env, IntoVal, Vec};

use super::setup::*;
use crate::Error;

const BRL_018: i128 = 18_000_000_000_000; // 0.18 USD per BRL, 14 decimals
const BUFFER: i128 = 25_0000000; // 25 USDC funded for the milestone

fn brl(local: i128) -> impl Fn(&Env) -> Vec<MilestoneTerms> {
    move |env| vec![env, local_ms(env, "BRL", local, BUFFER)]
}

#[test]
fn pays_the_exact_local_amount_and_returns_the_rest() {
    for net in NETS {
        let fx = deal(net, &brl(100_0000000)); // R$100 at 0.18 = 18 USDC
        let client_before = fx.bal(&fx.client);
        fx.submit(0);
        fx.at(T0 + REVIEW);
        fx.price("BRL", BRL_018);
        fx.acc().fire(&0);
        let received = Fx::net(BUFFER); // the account is the escrow receiver
        assert_eq!(fx.bal(&fx.provider), 18_0000000, "{net:?}");
        assert_eq!(fx.bal(&fx.client) - client_before, received - 18_0000000);
        assert_eq!(fx.bal(&fx.account), 0, "nothing stays in the account");
        assert_eq!(fx.bal(&fx.escrow), 0);
    }
}

#[test]
fn client_approval_settles_the_same_way() {
    let fx = deal(Net::Testnet, &brl(100_0000000));
    fx.submit(0);
    fx.price("BRL", BRL_018);
    fx.as_party(&fx.client, "approve", (0u32,).into_val(&fx.env));
    fx.acc().approve(&0);
    assert_eq!(fx.bal(&fx.provider), 18_0000000);
    assert_eq!(fx.bal(&fx.account), 0);
}

#[test]
fn a_short_buffer_pays_everything_to_the_provider() {
    for net in NETS {
        let fx = deal(net, &brl(200_0000000)); // R$200 = 36 USDC > 25 USDC buffer
        let client_before = fx.bal(&fx.client);
        fx.submit(0);
        fx.at(T0 + REVIEW);
        fx.price("BRL", BRL_018);
        fx.acc().fire(&0);
        assert_eq!(fx.bal(&fx.provider), Fx::net(BUFFER), "{net:?}");
        assert_eq!(fx.bal(&fx.client), client_before);
        assert_eq!(fx.bal(&fx.account), 0);
    }
}

#[test]
fn a_stale_price_stops_the_release() {
    for net in NETS {
        let fx = deal(net, &brl(100_0000000));
        fx.submit(0);
        fx.price("BRL", BRL_018);
        fx.at(fx.now() + REVIEW); // the last price is now an hour old
        assert_eq!(fx.acc().try_fire(&0), Err(Ok(Error::StalePrice)), "{net:?}");
        fx.as_party(&fx.client, "approve", (0u32,).into_val(&fx.env));
        assert_eq!(fx.acc().try_approve(&0), Err(Ok(Error::StalePrice)));
        // escrow untouched
        assert_eq!(fx.bal(&fx.escrow), BUFFER);
        let m = fx.tw().get().milestones.get(0).unwrap();
        assert!(!m.approved && !m.released);
        // a fresh round settles it
        fx.price("BRL", BRL_018);
        fx.acc().fire(&0);
        assert_eq!(fx.bal(&fx.provider), 18_0000000);
    }
}

#[test]
fn just_inside_the_age_limit_is_fine() {
    let fx = deal(Net::Testnet, &brl(100_0000000));
    fx.submit(0);
    fx.at(T0 + REVIEW);
    fx.price("BRL", BRL_018);
    let round = (fx.now() / 300) * 300;
    fx.at(round + 900);
    fx.acc().fire(&0);
    assert_eq!(fx.bal(&fx.provider), 18_0000000);
}

#[test]
fn an_unknown_or_unpriced_currency_stops_the_release() {
    let fx = deal(Net::Testnet, &|env| {
        vec![env, local_ms(env, "CLP", 10_000_0000000, BUFFER), local_ms(env, "ARS", 10_000_0000000, BUFFER)]
    });
    fx.submit(0);
    fx.submit(1);
    fx.at(T0 + REVIEW);
    fx.price("BRL", BRL_018);
    assert_eq!(fx.acc().try_fire(&0), Err(Ok(Error::NoPrice))); // not quoted by this oracle
    assert_eq!(fx.acc().try_fire(&1), Err(Ok(Error::NoPrice))); // quoted, never priced
    assert_eq!(fx.bal(&fx.escrow), 2 * BUFFER);
}

#[test]
fn gold_works_like_any_currency() {
    // 0.01 oz at 2,650 USD/oz = 26.5 USDC, buffer 30 USDC
    let fx = deal(Net::Mainnet, &|env| vec![env, local_ms(env, "XAU", 100_000, 30_0000000)]);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    fx.price("XAU", 2_650 * 100_000_000_000_000);
    fx.acc().fire(&0);
    assert_eq!(fx.bal(&fx.provider), 26_5000000);
    assert_eq!(fx.bal(&fx.account), 0);
}
