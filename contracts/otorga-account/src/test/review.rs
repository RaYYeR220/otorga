//! Regression tests for the independent review of Dec 18: each one replays a reported attack or
//! failure and asserts the fix.
extern crate std;

use otorga_common::testutils::{auth_error, failure};
use otorga_common::tw::{testnet, Tw};
use otorga_common::{DealTerms, Lineage, MilestoneTerms};
use soroban_sdk::testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke};
use soroban_sdk::xdr::{
    InvokeContractArgs, ScAddress, ScSymbol, ScVal, SorobanAddressCredentials, SorobanAuthorizationEntry,
    SorobanAuthorizedFunction, SorobanAuthorizedInvocation, SorobanCredentials,
};
use soroban_sdk::{
    contract, contractimpl, token, vec, Address, Env, IntoVal, InvokeError, String, Symbol, TryFromVal, Val, Vec,
};

use super::setup::*;
use crate::{Error, OtorgaAccount, Proof};

fn two(env: &Env) -> Vec<MilestoneTerms> {
    vec![env, token_ms(), token_ms()]
}

fn inv(
    env: &Env,
    contract: &Address,
    f: &str,
    args: Vec<Val>,
    subs: std::vec::Vec<SorobanAuthorizedInvocation>,
) -> SorobanAuthorizedInvocation {
    let args: std::vec::Vec<ScVal> = args.iter().map(|v| ScVal::try_from_val(env, &v).unwrap()).collect();
    SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: ScAddress::from(contract),
            function_name: ScSymbol(f.try_into().unwrap()),
            args: args.try_into().unwrap(),
        }),
        sub_invocations: subs.try_into().unwrap(),
    }
}

fn entry(fx: &Fx, root: SorobanAuthorizedInvocation) -> SorobanAuthorizationEntry {
    SorobanAuthorizationEntry {
        credentials: SorobanCredentials::Address(SorobanAddressCredentials {
            address: ScAddress::from(&fx.account),
            nonce: fx.next_nonce(),
            signature_expiration_ledger: fx.env.ledger().sequence() + 100,
            signature: ScVal::try_from_val(&fx.env, &IntoVal::<Env, Val>::into_val(&Proof::Rule, &fx.env)).unwrap(),
        }),
        root_invocation: root,
    }
}

fn referee(fx: &Fx) -> otorga_referee::OtorgaRefereeClient<'_> {
    otorga_referee::OtorgaRefereeClient::new(&fx.env, &fx.referee)
}

fn as_arbiter(fx: &Fx, i: u32, to_provider: i128) {
    fx.env.mock_auths(&[MockAuth {
        address: &fx.arbiter,
        invoke: &MockAuthInvoke {
            contract: &fx.referee,
            fn_name: "rule",
            args: (i, to_provider).into_val(&fx.env),
            sub_invokes: &[],
        },
    }]);
}

// ---- F-1 (critical): an entry whose sub-invocation never runs must not move any state

#[test]
fn f1_an_unexercised_sub_invocation_is_refused_and_changes_nothing() {
    for net in NETS {
        let fx = deal(net, &two);
        fx.submit(0);
        fx.at(T0 + REVIEW); // milestone 0 is due

        // root: an allowed housekeeping call; sub: a release that would never run
        let release = inv(&fx.env, &fx.escrow, "release_milestone_funds", fx.release_args(0, None), std::vec![]);
        let root = inv(
            &fx.env,
            &fx.escrow,
            "extend_contract_ttl",
            (fx.account.clone(), 100_000u32).into_val(&fx.env),
            std::vec![release],
        );
        fx.env.set_auths(&[entry(&fx, root)]);
        let msg = failure(|| fx.tw().extend_ttl(&fx.account, 100_000));
        assert_eq!(auth_error(&msg).as_deref(), Some("Error(Contract, #112)"), "{net:?}: {msg}");
        fx.env.set_auths(&[]);

        // nothing moved: the milestone still pays out
        assert!(!fx.acc().state(&0).released);
        fx.acc().fire(&0);
        assert_eq!(fx.bal(&fx.provider), Fx::net(AMOUNT), "{net:?}");
    }
}

#[test]
fn f1_an_approve_with_a_phantom_release_is_refused() {
    let fx = deal(Net::Mainnet, &two);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    let release = inv(&fx.env, &fx.escrow, "release_milestone_funds", fx.release_args(0, None), std::vec![]);
    let root =
        inv(&fx.env, &fx.escrow, "approve_milestone", (0u32, fx.account.clone()).into_val(&fx.env), std::vec![release]);
    fx.env.set_auths(&[entry(&fx, root)]);
    let msg = failure(|| fx.tw().approve(0, &fx.account));
    assert_eq!(auth_error(&msg).as_deref(), Some("Error(Contract, #112)"), "{msg}");
    fx.env.set_auths(&[]);
    // the honest native path still works
    fx.keeper_release(0);
    assert_eq!(fx.bal(&fx.provider), Fx::net(AMOUNT));
}

#[test]
fn f1_a_native_release_leaves_the_account_consistent() {
    // __check_auth writes nothing; state() reads Trustless Work's flags; fire answers Closed.
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    fx.keeper_release(0);
    let st = fx.acc().state(&0);
    assert!(st.approved && st.released);
    assert_eq!(fx.acc().try_fire(&0), Err(Ok(Error::Closed)));
    fx.as_party(&fx.client, "approve", (0u32,).into_val(&fx.env));
    assert_eq!(fx.acc().try_approve(&0), Err(Ok(Error::Closed)));
}

#[contract]
pub struct Prober;

#[contractimpl]
impl Prober {
    /// Call `f(args)` on `target` and swallow its failure.
    pub fn poke(env: Env, target: Address, f: Symbol, args: Vec<Val>) -> bool {
        env.try_invoke_contract::<(), InvokeError>(&target, &f, args).is_ok()
    }
}

#[test]
fn f1_a_failed_call_leaves_no_trace() {
    // a single, legitimate context whose call then traps inside Trustless Work (extend_to below the
    // threshold), with the failure swallowed by an outer contract
    let fx = deal(Net::Testnet, &two);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    let prober = fx.env.register(Prober, ());
    let root =
        inv(&fx.env, &fx.escrow, "extend_contract_ttl", (fx.account.clone(), 1u32).into_val(&fx.env), std::vec![]);
    fx.env.set_auths(&[entry(&fx, root)]);
    let ok = ProberClient::new(&fx.env, &prober).poke(
        &fx.escrow,
        &Symbol::new(&fx.env, "extend_contract_ttl"),
        &(fx.account.clone(), 1u32).into_val(&fx.env),
    );
    assert!(!ok, "Trustless Work traps");
    fx.env.set_auths(&[]);
    fx.acc().fire(&0);
    assert_eq!(fx.bal(&fx.provider), Fx::net(AMOUNT));
}

#[test]
fn a_rule_entry_cannot_drive_the_referee() {
    let fx = deal(Net::Testnet, &two);
    fx.at(DEADLINE);
    fx.rule_auth(&fx.escrow, "dispute_milestone", (0u32, fx.account.clone()).into_val(&fx.env));
    fx.tw().dispute(0, &fx.account);
    fx.rule_auth(&fx.referee, "refund", (0u32, AMOUNT).into_val(&fx.env));
    let msg = failure(|| referee(&fx).refund(&0, &AMOUNT));
    assert_eq!(auth_error(&msg).as_deref(), Some("Error(Contract, #113)"), "{msg}");
}

// ---- F-3: only Trustless Work's own wasm for the lineage binds

#[contract]
pub struct LookalikeEscrow;

#[contractimpl]
impl LookalikeEscrow {
    pub fn set(env: Env, e: testnet::Escrow) {
        env.storage().instance().set(&0u32, &e);
    }
    pub fn get_escrow(env: Env) -> testnet::Escrow {
        env.storage().instance().get(&0u32).unwrap()
    }
}

#[test]
fn f3_a_lookalike_escrow_does_not_bind() {
    let fx = deal(Net::Testnet, &two);
    let real = testnet::Client::new(&fx.env, &fx.escrow).get_escrow();
    let acc = Address::generate(&fx.env);
    let rf = Address::generate(&fx.env);
    let mut e = real.clone();
    e.roles.approver = acc.clone();
    e.roles.service_provider = acc.clone();
    e.roles.platform = acc.clone();
    e.roles.release_signer = acc.clone();
    e.roles.dispute_resolver = rf.clone();
    let fake = fx.env.register(LookalikeEscrow, ());
    LookalikeEscrowClient::new(&fx.env, &fake).set(&e);
    let msg = failure(|| {
        fx.env.register_at(&acc, OtorgaAccount, (fake.clone(), rf.clone(), fx.lineage.clone(), fx.terms.clone()));
    });
    assert!(msg.contains("Error(Contract, #123)"), "{msg}");
}

#[test]
fn f3_an_escrow_of_the_other_build_does_not_bind() {
    // a real testnet-build escrow offered under the mainnet lineage: the ABI would not match
    let fx = deal(Net::Testnet, &two);
    let acc = Address::generate(&fx.env);
    let rf = Address::generate(&fx.env);
    let escrow = fx.env.register(otorga_common::tw::wasm(&fx.lineage), ());
    fx.env.mock_all_auths();
    init_escrow(&fx.env, &escrow, &fx.lineage, &acc, &rf, &fx.terms);
    fx.env.set_auths(&[]);
    let msg = failure(|| {
        fx.env.register_at(&acc, OtorgaAccount, (escrow.clone(), rf.clone(), Lineage::Mainnet, fx.terms.clone()));
    });
    assert!(msg.contains("Error(Contract, #123)"), "{msg}");
}

// ---- F-2 / F-8: terms the account refuses to live under

fn try_bind(fx: &Fx, terms: &DealTerms) -> std::string::String {
    let acc = Address::generate(&fx.env);
    let rf = Address::generate(&fx.env);
    let escrow = fx.env.register(otorga_common::tw::wasm(&fx.lineage), ());
    fx.env.mock_all_auths();
    init_escrow(&fx.env, &escrow, &fx.lineage, &acc, &rf, terms);
    fx.env.set_auths(&[]);
    failure(|| {
        fx.env.register_at(&acc, OtorgaAccount, (escrow.clone(), rf.clone(), fx.lineage.clone(), terms.clone()));
    })
}

#[test]
fn f8_a_review_window_below_the_minimum_is_refused() {
    let fx = deal(Net::Testnet, &two);
    let mut t = fx.terms.clone();
    let mut m = t.milestones.get(0).unwrap();
    m.review_secs = otorga_common::MIN_REVIEW_SECS - 1;
    t.milestones.set(0, m);
    assert!(try_bind(&fx, &t).contains("Error(Contract, #122)"));
}

#[test]
fn f8_a_deadline_in_the_past_is_refused() {
    let fx = deal(Net::Testnet, &two);
    let mut t = fx.terms.clone();
    let mut m = t.milestones.get(0).unwrap();
    m.deadline = fx.now();
    t.milestones.set(0, m);
    assert!(try_bind(&fx, &t).contains("Error(Contract, #122)"));
}

#[test]
fn f8_the_arbiter_cannot_be_a_party() {
    let fx = deal(Net::Testnet, &two);
    for party in [fx.client.clone(), fx.provider.clone()] {
        let mut t = fx.terms.clone();
        t.arbiter = party;
        assert!(try_bind(&fx, &t).contains("Error(Contract, #122)"));
    }
    let mut t = fx.terms.clone();
    t.client = fx.provider.clone();
    assert!(try_bind(&fx, &t).contains("Error(Contract, #122)"));
}

#[test]
fn f2_self_serving_terms_do_not_bind() {
    // the clauses a creator could have picked after funding: no window, itself as client and arbiter
    let fx = deal(Net::Testnet, &two);
    let mut t = fx.terms.clone();
    t.client = fx.provider.clone();
    t.arbiter = fx.provider.clone();
    let mut ms = Vec::new(&fx.env);
    for mut m in fx.terms.milestones.iter() {
        m.review_secs = 0;
        m.deadline = 0;
        ms.push_back(m);
    }
    t.milestones = ms;
    assert!(try_bind(&fx, &t).contains("Error(Contract, #122)"));
}

// ---- F-4: whatever is left in the escrow goes back to the client

#[test]
fn f4_sweep_returns_overfunding_to_the_client() {
    for net in NETS {
        let fx = deal(net, &two);
        fx.env.mock_all_auths();
        fx.tw().fund(&fx.client, 10_0000000); // 10 USDC more than the milestones
        fx.env.set_auths(&[]);
        fx.submit(0);
        assert_eq!(referee(&fx).try_sweep(), Err(Ok(otorga_referee::Error::NotFinished)));
        fx.at(T0 + REVIEW);
        fx.acc().fire(&0);
        fx.at(DEADLINE);
        fx.acc().expire(&1);
        assert_eq!(fx.bal(&fx.escrow), 10_0000000, "{net:?}");
        let before = fx.bal(&fx.client);
        assert_eq!(referee(&fx).sweep(), 10_0000000); // anyone
        assert_eq!(fx.bal(&fx.client) - before, Fx::net(10_0000000));
        assert_eq!(fx.bal(&fx.escrow), 0);
        assert_eq!(referee(&fx).try_sweep(), Err(Ok(otorga_referee::Error::NothingToSweep)));
    }
}

// ---- F-6: a failing transfer to the client does not block the provider

#[test]
fn f6_the_provider_is_paid_even_if_the_client_cannot_receive() {
    const BRL_018: i128 = 18_000_000_000_000;
    let fx = deal(Net::Testnet, &|env| vec![env, local_ms(env, "BRL", 100_0000000, 25_0000000)]);
    fx.submit(0);
    fx.at(T0 + REVIEW);
    fx.price("BRL", BRL_018);
    fx.sac.issuer().set_flag(soroban_sdk::testutils::IssuerFlags::RevocableFlag);
    fx.env.mock_all_auths();
    token::StellarAssetClient::new(&fx.env, &fx.token).set_authorized(&fx.client, &false);
    fx.env.set_auths(&[]);
    let client_before = fx.bal(&fx.client);

    fx.acc().fire(&0);
    assert_eq!(fx.bal(&fx.provider), 18_0000000, "the provider is paid");
    let held = Fx::net(25_0000000) - 18_0000000;
    assert_eq!(fx.acc().owed(), held);
    assert_eq!(fx.bal(&fx.account), held);
    assert!(fx.acc().try_claim().is_err(), "still frozen: nothing moves");
    assert_eq!(fx.acc().owed(), held);

    // once the client can receive again, anyone pays it out
    fx.env.mock_all_auths();
    token::StellarAssetClient::new(&fx.env, &fx.token).set_authorized(&fx.client, &true);
    fx.env.set_auths(&[]);
    assert_eq!(fx.acc().claim(), held);
    assert_eq!(fx.bal(&fx.client) - client_before, held);
    assert_eq!(fx.bal(&fx.account), 0);
    assert_eq!(fx.acc().try_claim(), Err(Ok(Error::NothingToClaim)));
}

// ---- F-7: after a missed deadline with nothing delivered, the refund wins

#[test]
fn f7_no_party_dispute_after_a_missed_deadline() {
    let fx = deal(Net::Testnet, &two);
    fx.at(DEADLINE + 10);
    let reason = fx.s("late");
    fx.as_party(&fx.provider, "dispute", (1u32, fx.provider.clone(), reason.clone()).into_val(&fx.env));
    assert_eq!(fx.acc().try_dispute(&1, &fx.provider, &reason), Err(Ok(Error::DeadlinePassed)));
    let before = fx.bal(&fx.client);
    fx.acc().expire(&1);
    assert_eq!(fx.bal(&fx.client) - before, Fx::net(AMOUNT));
}

#[test]
fn f7_the_arbiter_cannot_rule_once_an_undelivered_milestone_is_overdue() {
    // a dispute opened before the deadline, nothing ever submitted: at the deadline the refund wins
    let fx = deal(Net::Testnet, &two);
    fx.at(DEADLINE - 100);
    fx.dispute(1, &fx.provider);
    fx.at(DEADLINE);
    as_arbiter(&fx, 1, AMOUNT);
    assert_eq!(referee(&fx).try_rule(&1, &AMOUNT), Err(Ok(otorga_referee::Error::DeadlineRefund)));
    let before = fx.bal(&fx.client);
    fx.acc().expire(&1);
    assert_eq!(fx.bal(&fx.client) - before, Fx::net(AMOUNT));
    assert_eq!(fx.bal(&fx.provider), 0);
}

#[test]
fn f7_before_the_deadline_the_arbiter_still_rules() {
    let fx = deal(Net::Testnet, &two);
    fx.at(DEADLINE - 100);
    fx.dispute(1, &fx.client);
    as_arbiter(&fx, 1, 0);
    referee(&fx).rule(&1, &0);
    assert!(fx.tw().get().milestones.get(1).unwrap().resolved);
}

// ---- F-5: documented limit, the mainnet build pays its fee account in the escrow's token

#[test]
fn f5_the_mainnet_fee_account_must_trust_the_token() {
    let env = Env::default();
    env.ledger().set_timestamp(T0);
    env.ledger().set_sequence_number(1_000);
    env.mock_all_auths();
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let token = sac.address();
    let lineage = Lineage::Mainnet; // the fee account has no trustline for this asset
    let client = Address::generate(&env);
    let provider = Address::generate(&env);
    token::StellarAssetClient::new(&env, &token).mint(&client, &1_000_0000000);
    let account = Address::generate(&env);
    let referee_id = Address::generate(&env);
    let terms = DealTerms {
        title: String::from_str(&env, "t"),
        client: client.clone(),
        provider: provider.clone(),
        token: token.clone(),
        milestones: vec![&env, token_ms(), token_ms()],
        arbiter: Address::generate(&env),
        reflector: Address::generate(&env),
    };
    let escrow = env.register(otorga_common::tw::wasm(&lineage), ());
    init_escrow(&env, &escrow, &lineage, &account, &referee_id, &terms);
    env.register_at(
        &referee_id,
        otorga_referee::OtorgaReferee,
        (account.clone(), escrow.clone(), lineage.clone(), client.clone(), provider.clone(), terms.arbiter.clone()),
    );
    env.register_at(&account, OtorgaAccount, (escrow.clone(), referee_id.clone(), lineage.clone(), terms.clone()));
    Tw::new(&env, &escrow, &lineage).fund(&client, 2 * AMOUNT);
    let a = crate::OtorgaAccountClient::new(&env, &account);
    a.submit(&0, &String::from_str(&env, "x"));
    env.ledger().set_timestamp(T0 + REVIEW);
    let msg = failure(|| a.fire(&0));
    assert!(msg.contains("Error("), "{msg}");
    assert_eq!(token::Client::new(&env, &token).balance(&escrow), 2 * AMOUNT);
}
