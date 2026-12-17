//! Parties and keepers acting through the account's own entrypoints, on both Trustless Work builds.
extern crate std;

use otorga_common::tw::Tw;
use otorga_common::{Action, DealTerms, MilestoneState};
use soroban_sdk::testutils::Address as _;
use soroban_sdk::{vec, Address, Env, IntoVal, Vec};

use super::setup::*;
use crate::{Error, OtorgaAccount};

/// Two plain token milestones.
fn one(env: &Env) -> Vec<otorga_common::MilestoneTerms> {
    vec![env, token_ms(), token_ms()]
}

#[test]
fn silence_releases_after_the_review_window() {
    for net in NETS {
        let fx = deal(net, &one);
        fx.submit(0);
        let st = fx.acc().state(&0);
        assert_eq!(st.submitted_at, T0);
        let m = fx.tw().get().milestones.get(0).unwrap();
        assert_eq!(m.status, fx.s("submitted"));

        fx.at(T0 + REVIEW);
        fx.acc().fire(&0); // anyone, no signature
        assert_eq!(fx.bal(&fx.provider), Fx::net(AMOUNT), "{net:?}");
        assert_eq!(fx.bal(&fx.fee_to), AMOUNT * 30 / 10_000);
        assert_eq!(fx.bal(&fx.escrow), AMOUNT);
        let st = fx.acc().state(&0);
        assert!(st.approved && st.released && !st.disputed && !st.refunded);
        assert_eq!(fx.acc().try_fire(&0), Err(Ok(Error::Closed)));
    }
}

#[test]
fn client_can_approve_right_away() {
    for net in NETS {
        let fx = deal(net, &one);
        fx.submit(1);
        fx.as_party(&fx.client, "approve", (1u32,).into_val(&fx.env));
        fx.acc().approve(&1);
        assert_eq!(fx.bal(&fx.provider), Fx::net(AMOUNT), "{net:?}");
        assert!(fx.acc().state(&1).released);
    }
}

#[test]
fn only_the_client_approves() {
    let fx = deal(Net::Testnet, &one);
    fx.submit(0);
    fx.as_party(&fx.provider, "approve", (0u32,).into_val(&fx.env));
    assert!(fx.acc().try_approve(&0).is_err());
    assert_eq!(fx.bal(&fx.provider), 0);
}

#[test]
fn a_dispute_stops_the_clock() {
    for net in NETS {
        let fx = deal(net, &one);
        fx.submit(0);
        fx.at(T0 + REVIEW - 5);
        fx.dispute(0, &fx.client); // one ledger before the window closes
        assert!(fx.tw().get().milestones.get(0).unwrap().disputed);
        fx.at(T0 + REVIEW);
        assert_eq!(fx.acc().try_fire(&0), Err(Ok(Error::Disputed)), "{net:?}");
        assert_eq!(fx.bal(&fx.provider), 0);
        assert!(fx.acc().state(&0).disputed);
    }
}

#[test]
fn either_party_may_dispute_but_nobody_else() {
    let fx = deal(Net::Testnet, &one);
    fx.submit(0);
    fx.dispute(0, &fx.provider);
    assert!(fx.acc().state(&0).disputed);

    let stranger = Address::generate(&fx.env);
    let reason = fx.s("x");
    fx.as_party(&stranger, "dispute", (1u32, stranger.clone(), reason.clone()).into_val(&fx.env));
    assert_eq!(fx.acc().try_dispute(&1, &stranger, &reason), Err(Ok(Error::NotParty)));
}

#[test]
fn fire_waits_for_the_window() {
    for net in NETS {
        let fx = deal(net, &one);
        assert_eq!(fx.acc().try_fire(&0), Err(Ok(Error::NotSubmitted)));
        fx.submit(0);
        fx.at(T0 + REVIEW - 1);
        assert_eq!(fx.acc().try_fire(&0), Err(Ok(Error::WindowOpen)), "{net:?}");
    }
}

#[test]
fn expire_refunds_after_a_missed_deadline() {
    for net in NETS {
        let fx = deal(net, &one);
        fx.at(DEADLINE - 1);
        assert_eq!(fx.acc().try_expire(&1), Err(Ok(Error::DeadlineNotReached)), "{net:?}");
        fx.at(DEADLINE);
        let before = fx.bal(&fx.client);
        fx.acc().expire(&1); // anyone
        assert_eq!(fx.bal(&fx.client) - before, Fx::net(AMOUNT), "{net:?}");
        let m = fx.tw().get().milestones.get(1).unwrap();
        assert!(m.resolved && !m.disputed);
        assert!(fx.acc().state(&1).refunded);
        assert_eq!(fx.bal(&fx.escrow), AMOUNT);
        assert_eq!(fx.acc().try_expire(&1), Err(Ok(Error::Closed)));
    }
}

#[test]
fn delivered_milestones_do_not_expire() {
    let fx = deal(Net::Testnet, &one);
    fx.submit(0);
    fx.at(DEADLINE);
    assert_eq!(fx.acc().try_expire(&0), Err(Ok(Error::AlreadySubmitted)));
}

#[test]
fn no_submission_after_the_deadline_or_twice() {
    let fx = deal(Net::Testnet, &one);
    fx.submit(0);
    let ev = fx.s("again");
    fx.as_party(&fx.provider, "submit", (0u32, ev.clone()).into_val(&fx.env));
    assert_eq!(fx.acc().try_submit(&0, &ev), Err(Ok(Error::AlreadySubmitted)));
    fx.at(DEADLINE);
    fx.as_party(&fx.provider, "submit", (1u32, ev.clone()).into_val(&fx.env));
    assert_eq!(fx.acc().try_submit(&1, &ev), Err(Ok(Error::DeadlinePassed)));
}

#[test]
fn only_the_provider_submits() {
    let fx = deal(Net::Testnet, &one);
    let ev = fx.s("x");
    fx.as_party(&fx.client, "submit", (0u32, ev.clone()).into_val(&fx.env));
    assert!(fx.acc().try_submit(&0, &ev).is_err());
}

#[test]
fn due_lists_what_a_keeper_can_do() {
    let fx = deal(Net::Testnet, &one);
    fx.submit(0);
    assert_eq!(fx.acc().due(&T0), vec![&fx.env]);
    assert_eq!(fx.acc().due(&(T0 + REVIEW)), vec![&fx.env, (0u32, Action::Release)]);
    assert_eq!(fx.acc().due(&DEADLINE), vec![&fx.env, (0u32, Action::Release), (1u32, Action::Expire)]);
    fx.dispute(0, &fx.client);
    assert_eq!(fx.acc().due(&DEADLINE), vec![&fx.env, (1u32, Action::Expire)]);
}

#[test]
fn terms_are_kept_and_hashed() {
    let fx = deal(Net::Testnet, &one);
    assert_eq!(fx.acc().terms(), fx.terms);
    let (escrow, referee, lineage) = fx.acc().binding();
    assert_eq!((escrow, referee), (fx.escrow.clone(), fx.referee.clone()));
    assert_eq!(lineage, fx.lineage);
    use soroban_sdk::xdr::ToXdr;
    let h: soroban_sdk::BytesN<32> = fx.env.crypto().sha256(&fx.terms.clone().to_xdr(&fx.env)).into();
    assert_eq!(fx.acc().terms_hash(), h);
    assert_eq!(fx.acc().state(&0), MilestoneState::default());
}

// ---- Review focus 4: an account only binds to an escrow whose roles name it and its referee.

fn try_bind(fx: &Fx, account: &Address, referee: &Address, terms: &DealTerms) -> std::string::String {
    otorga_common::testutils::failure(|| {
        fx.env.register_at(
            account,
            OtorgaAccount,
            (fx.escrow.clone(), referee.clone(), fx.lineage.clone(), terms.clone()),
        );
    })
}

#[test]
fn constructor_refuses_an_escrow_it_does_not_hold() {
    for net in NETS {
        let fx = deal(net, &one);
        // a second account (or anyone) pointing at fx's escrow
        let intruder = Address::generate(&fx.env);
        let msg = try_bind(&fx, &intruder, &fx.referee, &fx.terms);
        assert!(msg.contains("Error(Contract, #100)"), "{net:?}: {msg}");
        // the right account address but a different referee
        let other_ref = Address::generate(&fx.env);
        let msg = try_bind(&fx, &Address::generate(&fx.env), &other_ref, &fx.terms);
        assert!(msg.contains("Error(Contract, #100)"), "{msg}");
    }
}

#[test]
fn constructor_refuses_terms_that_do_not_match_the_escrow() {
    let env_terms = |fx: &Fx| fx.terms.clone();
    let fx = deal(Net::Testnet, &one);
    // a fresh escrow whose roles name `acc`/`rf`, then terms that disagree with it
    let acc = Address::generate(&fx.env);
    let rf = Address::generate(&fx.env);
    let escrow = fx.env.register(otorga_common::tw::wasm(&fx.lineage), ());
    fx.env.mock_all_auths();
    init_escrow(&fx.env, &escrow, &fx.lineage, &acc, &rf, &fx.terms);
    fx.env.set_auths(&[]);
    let mut bad = env_terms(&fx);
    let mut m = bad.milestones.get(0).unwrap();
    m.amount += 1;
    bad.milestones.set(0, m);
    let msg = otorga_common::testutils::failure(|| {
        fx.env.register_at(&acc, OtorgaAccount, (escrow.clone(), rf.clone(), fx.lineage.clone(), bad.clone()));
    });
    assert!(msg.contains("Error(Contract, #101)"), "{msg}");
    // the matching terms bind fine
    fx.env.register_at(&acc, OtorgaAccount, (escrow.clone(), rf.clone(), fx.lineage.clone(), fx.terms.clone()));
    assert_eq!(Tw::new(&fx.env, &escrow, &fx.lineage).get().approver, acc);
}
