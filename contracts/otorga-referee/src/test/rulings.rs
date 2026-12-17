//! The referee on the real Trustless Work wasm: deadline refunds on its account's word, arbiter
//! rulings on party disputes, nothing else.
extern crate std;

use otorga_common::testutils::failure;
use otorga_common::MilestoneTerms;
use soroban_sdk::testutils::{Address as _, MockAuth, MockAuthInvoke};
use soroban_sdk::{vec, Address, Env, IntoVal, Vec};

use super::setup::*;
use crate::{Error, OtorgaRefereeClient};

fn two(env: &Env) -> Vec<MilestoneTerms> {
    vec![env, token_ms(), token_ms()]
}

fn referee(fx: &Fx) -> OtorgaRefereeClient<'_> {
    OtorgaRefereeClient::new(&fx.env, &fx.referee)
}

fn as_arbiter(fx: &Fx, who: &Address, i: u32, to_provider: i128) {
    fx.env.mock_auths(&[MockAuth {
        address: who,
        invoke: &MockAuthInvoke {
            contract: &fx.referee,
            fn_name: "rule",
            args: (i, to_provider).into_val(&fx.env),
            sub_invokes: &[],
        },
    }]);
}

#[test]
fn deadline_refund_goes_back_to_the_client() {
    for net in NETS {
        let fx = deal(net, &two);
        fx.at(DEADLINE);
        let before = fx.bal(&fx.client);
        fx.acc().expire(&0);
        // distributions are gross: Trustless Work takes its 0.3% out of the refund
        assert_eq!(fx.bal(&fx.client) - before, AMOUNT - AMOUNT * 30 / 10_000, "{net:?}");
        assert_eq!(fx.bal(&fx.fee_to), AMOUNT * 30 / 10_000);
        assert!(fx.tw().get().milestones.get(0).unwrap().resolved);
    }
}

#[test]
fn arbiter_splits_a_disputed_milestone() {
    for net in NETS {
        let fx = deal(net, &two);
        fx.submit(0);
        fx.dispute(0, &fx.client);
        let to_provider = AMOUNT * 70 / 100;
        as_arbiter(&fx, &fx.arbiter, 0, to_provider);
        referee(&fx).rule(&0, &to_provider);
        // the 0.3% fee is taken pro rata from each share
        assert_eq!(fx.bal(&fx.provider), to_provider - to_provider * 30 / 10_000, "{net:?}");
        let to_client = AMOUNT - to_provider;
        assert_eq!(fx.bal(&fx.client), 1_000_000_0000000 - 2 * AMOUNT + to_client - to_client * 30 / 10_000);
        let m = fx.tw().get().milestones.get(0).unwrap();
        assert!(m.resolved && !m.released);
    }
}

#[test]
fn arbiter_can_give_everything_to_one_side() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.dispute(0, &fx.provider);
    as_arbiter(&fx, &fx.arbiter, 0, AMOUNT);
    referee(&fx).rule(&0, &AMOUNT);
    assert_eq!(fx.bal(&fx.provider), Fx::net(AMOUNT));
}

#[test]
fn only_the_arbiter_rules() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.dispute(0, &fx.client);
    let stranger = Address::generate(&fx.env);
    as_arbiter(&fx, &stranger, 0, AMOUNT);
    assert!(referee(&fx).try_rule(&0, &AMOUNT).is_err());
    assert_eq!(fx.bal(&fx.provider), 0);
}

#[test]
fn no_ruling_without_a_party_dispute() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    as_arbiter(&fx, &fx.arbiter, 0, AMOUNT);
    assert_eq!(referee(&fx).try_rule(&0, &AMOUNT), Err(Ok(Error::NotDisputed)));
    // nor on a deadline dispute opened by a keeper
    fx.at(DEADLINE);
    fx.rule_auth(&fx.escrow, "dispute_milestone", (1u32, fx.account.clone()).into_val(&fx.env));
    fx.tw().dispute(1, &fx.account);
    as_arbiter(&fx, &fx.arbiter, 1, AMOUNT);
    assert_eq!(referee(&fx).try_rule(&1, &AMOUNT), Err(Ok(Error::NotDisputed)));
}

#[test]
fn a_ruling_cannot_exceed_the_milestone() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.dispute(0, &fx.client);
    as_arbiter(&fx, &fx.arbiter, 0, AMOUNT + 1);
    assert_eq!(referee(&fx).try_rule(&0, &(AMOUNT + 1)), Err(Ok(Error::BadSplit)));
}

#[test]
fn strangers_cannot_ask_for_a_refund() {
    for net in NETS {
        let fx = deal(net, &two);
        fx.at(DEADLINE);
        fx.rule_auth(&fx.escrow, "dispute_milestone", (0u32, fx.account.clone()).into_val(&fx.env));
        fx.tw().dispute(0, &fx.account);
        // the client (or anyone) calling refund directly is not the account
        fx.env.mock_auths(&[MockAuth {
            address: &fx.client,
            invoke: &MockAuthInvoke {
                contract: &fx.referee,
                fn_name: "refund",
                args: (0u32, AMOUNT).into_val(&fx.env),
                sub_invokes: &[],
            },
        }]);
        let msg = failure(|| referee(&fx).refund(&0, &AMOUNT));
        assert!(msg.contains("Error(Auth"), "{net:?}: {msg}");
        fx.env.set_auths(&[]);
        let msg = failure(|| referee(&fx).refund(&0, &AMOUNT));
        assert!(msg.contains("Error(Auth"), "{msg}");
        assert!(fx.tw().get().milestones.get(0).unwrap().disputed);
    }
}

#[test]
fn config_names_the_deal() {
    let fx = deal(Net::Mainnet, &two);
    let c = referee(&fx).config();
    assert_eq!(
        (c.account, c.escrow, c.client, c.provider, c.arbiter),
        (fx.account.clone(), fx.escrow.clone(), fx.client.clone(), fx.provider.clone(), fx.arbiter.clone())
    );
}
