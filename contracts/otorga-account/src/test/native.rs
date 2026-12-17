//! Native clause path: a keeper with no role calls Trustless Work directly and the account's
//! `__check_auth` decides, from a real authorization entry carrying `Proof::Rule`.
extern crate std;

use otorga_common::testutils::{account_auth_entry, auth_error, failure, Creds};
use otorga_common::tw::{testnet, Tw};
use otorga_common::{Lineage, MilestoneTerms};
use soroban_sdk::testutils::{Address as _, MockAuth, MockAuthInvoke};
use soroban_sdk::{token, vec, Address, Env, IntoVal, Vec};

use super::setup::*;
use crate::Proof;

fn two(env: &Env) -> Vec<MilestoneTerms> {
    vec![env, token_ms(), token_ms()]
}

fn rejected(fx: &Fx, f: impl FnOnce()) -> std::string::String {
    let msg = failure(f);
    auth_error(&msg).unwrap_or_else(|| panic!("not an account auth failure ({:?}): {msg}", fx.net))
}

#[test]
fn keeper_releases_through_trustless_work_after_the_window() {
    for net in NETS {
        let fx = deal(net, &two);
        fx.submit(0);
        fx.at(T0 + REVIEW);
        fx.keeper_release(0);
        assert_eq!(fx.bal(&fx.provider), Fx::net(AMOUNT), "{net:?}");
        assert_eq!(fx.bal(&fx.fee_to), AMOUNT * 30 / 10_000);
        let m = fx.tw().get().milestones.get(0).unwrap();
        assert!(m.approved && m.released);
        let st = fx.acc().state(&0);
        assert!(st.approved && st.released);
        // the account's own record is closed too: fire now refuses
        assert_eq!(fx.acc().try_fire(&0), Err(Ok(crate::Error::Closed)));
    }
}

#[test]
fn classic_address_credentials_work_too() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    fx.rule_auth_creds(&fx.escrow, "approve_milestone", (0u32, fx.account.clone()).into_val(&fx.env), Creds::V1);
    fx.tw().approve(0, &fx.account);
    fx.rule_auth_creds(&fx.escrow, "release_milestone_funds", fx.release_args(0, None), Creds::V1);
    fx.tw().release(0, &fx.account);
    assert_eq!(fx.bal(&fx.provider), Fx::net(AMOUNT));
}

#[test]
fn keeper_is_refused_before_the_window() {
    for net in NETS {
        let fx = deal(net, &two);
        fx.submit(0);
        fx.at(T0 + REVIEW - 1);
        fx.rule_auth(&fx.escrow, "approve_milestone", (0u32, fx.account.clone()).into_val(&fx.env));
        assert_eq!(rejected(&fx, || fx.tw().approve(0, &fx.account)), "Error(Contract, #105)");
        // never submitted
        fx.at(T0 + 10 * REVIEW);
        fx.rule_auth(&fx.escrow, "approve_milestone", (1u32, fx.account.clone()).into_val(&fx.env));
        assert_eq!(rejected(&fx, || fx.tw().approve(1, &fx.account)), "Error(Contract, #103)");
        assert_eq!(fx.bal(&fx.provider), 0);
    }
}

#[test]
fn a_dispute_one_ledger_earlier_wins() {
    for net in NETS {
        let fx = deal(net, &two);
        fx.submit(0);
        fx.at(T0 + REVIEW - 5);
        fx.dispute(0, &fx.client);
        fx.at(T0 + REVIEW);
        fx.rule_auth(&fx.escrow, "approve_milestone", (0u32, fx.account.clone()).into_val(&fx.env));
        assert_eq!(rejected(&fx, || fx.tw().approve(0, &fx.account)), "Error(Contract, #106)", "{net:?}");
        assert_eq!(fx.acc().try_fire(&0), Err(Ok(crate::Error::Disputed)));
        assert_eq!(fx.bal(&fx.provider), 0);
    }
}

#[test]
fn a_dispute_between_approve_and_release_wins() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    fx.rule_auth(&fx.escrow, "approve_milestone", (0u32, fx.account.clone()).into_val(&fx.env));
    fx.tw().approve(0, &fx.account);
    fx.dispute(0, &fx.client);
    fx.rule_auth(&fx.escrow, "release_milestone_funds", fx.release_args(0, None));
    // Trustless Work itself refuses a disputed release (#32) before it asks the account
    let msg = failure(|| fx.tw().release(0, &fx.account));
    assert!(msg.contains("Error(Contract, #32)"), "{msg}");
    assert_eq!(fx.bal(&fx.provider), 0);
    assert_eq!(fx.acc().try_fire(&0), Err(Ok(crate::Error::Disputed)));
}

#[test]
fn other_escrow_functions_are_refused() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.at(T0 + REVIEW); // a clause holds for milestone 0, and still nothing else is allowed
    let upd = testnet::MilestoneUpdate { index: 1, status: fx.s("submitted"), evidence: None };
    let ups = vec![&fx.env, upd];
    fx.rule_auth(&fx.escrow, "change_milestone_status", (ups.clone(), fx.account.clone()).into_val(&fx.env));
    let c = testnet::Client::new(&fx.env, &fx.escrow);
    assert_eq!(rejected(&fx, || c.change_milestone_status(&ups, &fx.account)), "Error(Contract, #114)");
}

#[test]
fn other_contracts_are_refused() {
    let fx = deal(Net::Testnet, &two);
    fx.env.mock_all_auths();
    token::StellarAssetClient::new(&fx.env, &fx.token).mint(&fx.account, &1_000);
    fx.env.set_auths(&[]);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    let thief = Address::generate(&fx.env);
    fx.rule_auth(&fx.token, "transfer", (fx.account.clone(), thief.clone(), 1_000i128).into_val(&fx.env));
    assert_eq!(rejected(&fx, || fx.tk().transfer(&fx.account, &thief, &1_000)), "Error(Contract, #113)");
    assert_eq!(fx.bal(&thief), 0);
}

#[test]
fn keeper_cannot_pick_the_fee_address() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    fx.rule_auth(&fx.escrow, "approve_milestone", (0u32, fx.account.clone()).into_val(&fx.env));
    fx.tw().approve(0, &fx.account);
    let thief = Address::generate(&fx.env);
    fx.rule_auth(&fx.escrow, "release_milestone_funds", fx.release_args(0, Some(&thief)));
    let rogue = Tw::new(&fx.env, &fx.escrow, &Lineage::Testnet(thief.clone()));
    assert_eq!(rejected(&fx, || rogue.release(0, &fx.account)), "Error(Contract, #117)");
    assert_eq!(fx.bal(&thief), 0);
    assert_eq!(fx.bal(&fx.provider), 0);
}

#[test]
fn a_nonce_is_good_once() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.submit(1);
    fx.at(T0 + REVIEW);
    let n = fx.next_nonce();
    let rule = || Proof::Rule.into_val(&fx.env);
    let a = account_auth_entry(
        &fx.env,
        &fx.account,
        n,
        rule(),
        &fx.escrow,
        "approve_milestone",
        (0u32, fx.account.clone()).into_val(&fx.env),
        Creds::V2,
    );
    let b = account_auth_entry(
        &fx.env,
        &fx.account,
        n,
        rule(),
        &fx.escrow,
        "approve_milestone",
        (1u32, fx.account.clone()).into_val(&fx.env),
        Creds::V2,
    );
    fx.env.set_auths(&[a]);
    fx.tw().approve(0, &fx.account);
    fx.env.set_auths(&[b]);
    let msg = failure(|| fx.tw().approve(1, &fx.account));
    assert!(msg.contains("nonce already exists"), "{msg}");
}

#[test]
fn no_entry_no_authority() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    fx.env.set_auths(&[]);
    let msg = failure(|| fx.tw().approve(0, &fx.account));
    assert!(msg.contains("Error(Auth, InvalidAction)"), "{msg}");
}

#[test]
fn local_value_never_releases_natively() {
    let fx = deal(Net::Testnet, &|env| vec![env, local_ms(env, "BRL", 100_0000000, 25_0000000)]);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    fx.rule_auth(&fx.escrow, "approve_milestone", (0u32, fx.account.clone()).into_val(&fx.env));
    assert_eq!(rejected(&fx, || fx.tw().approve(0, &fx.account)), "Error(Contract, #118)");
}

#[test]
fn keeper_opens_the_deadline_dispute_then_expire_refunds() {
    for net in NETS {
        let fx = deal(net, &two);
        fx.at(DEADLINE - 1);
        fx.rule_auth(&fx.escrow, "dispute_milestone", (1u32, fx.account.clone()).into_val(&fx.env));
        assert_eq!(rejected(&fx, || fx.tw().dispute(1, &fx.account)), "Error(Contract, #108)", "{net:?}");
        fx.at(DEADLINE);
        fx.rule_auth(&fx.escrow, "dispute_milestone", (1u32, fx.account.clone()).into_val(&fx.env));
        fx.tw().dispute(1, &fx.account);
        assert!(fx.tw().get().milestones.get(1).unwrap().disputed);
        // a deadline dispute is not a party dispute: the arbiter cannot rule on it
        assert!(!fx.acc().state(&1).disputed);
        let before = fx.bal(&fx.client);
        fx.acc().expire(&1);
        assert_eq!(fx.bal(&fx.client) - before, Fx::net(AMOUNT), "{net:?}");
    }
}

#[test]
fn delivered_milestones_cannot_be_disputed_natively() {
    let fx = deal(Net::Testnet, &two);
    fx.submit(1);
    fx.at(DEADLINE);
    fx.rule_auth(&fx.escrow, "dispute_milestone", (1u32, fx.account.clone()).into_val(&fx.env));
    assert_eq!(rejected(&fx, || fx.tw().dispute(1, &fx.account)), "Error(Contract, #104)");
}

#[test]
fn anyone_may_extend_the_escrow_ttl() {
    for net in NETS {
        let fx = deal(net, &two);
        fx.rule_auth(&fx.escrow, "extend_contract_ttl", (fx.account.clone(), 100_000u32).into_val(&fx.env));
        fx.tw().extend_ttl(&fx.account, 100_000);
    }
}

#[test]
fn a_human_signature_is_not_needed_and_not_enough() {
    // mocking the client's signature for a direct approve does not help: only the account can
    // authorize as approver, and it only does so by its clauses.
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.env.mock_auths(&[MockAuth {
        address: &fx.client,
        invoke: &MockAuthInvoke {
            contract: &fx.escrow,
            fn_name: "approve_milestone",
            args: (0u32, fx.account.clone()).into_val(&fx.env),
            sub_invokes: &[],
        },
    }]);
    let msg = failure(|| fx.tw().approve(0, &fx.account));
    assert!(msg.contains("Error(Auth"), "{msg}");
}
