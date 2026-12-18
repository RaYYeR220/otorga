//! The factory on the real Trustless Work wasm with the compiled Otorga account and referee
//! wasms (build them first with `stellar contract build`).
extern crate std;

use otorga_common::testutils::{account_auth_entry, failure, fund_g_account, Creds, TW_MAINNET_FEE};
use otorga_common::tw::{self, NewMilestone, NewRoles, Tw};
use otorga_common::{Deal, DealTerms, Lineage, LocalValue, MilestoneTerms, Settlement};
use soroban_sdk::testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke};
use soroban_sdk::{token, vec, Address, BytesN, Env, IntoVal, String, Symbol, Val, Vec};

use crate::{OtorgaFactory, OtorgaFactoryClient};

mod account {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/otorga_account.wasm");
}
mod referee {
    soroban_sdk::contractimport!(file = "../target/wasm32v1-none/release/otorga_referee.wasm");
}

const T0: u64 = 1_800_000_000;
const AMOUNT: i128 = 100_0000000;

struct Fx {
    env: Env,
    lineage: Lineage,
    factory: Address,
    token: Address,
    creator: Address,
    client: Address,
    provider: Address,
    arbiter: Address,
}

fn setup(mainnet: bool) -> Fx {
    let env = Env::default();
    env.ledger().set_timestamp(T0);
    env.ledger().set_sequence_number(1_000);
    env.mock_all_auths(); // setup only
    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let lineage = if mainnet {
        let fee = Address::from_str(&env, TW_MAINNET_FEE);
        fund_g_account(&env, &fee, &sac);
        Lineage::Mainnet
    } else {
        Lineage::Testnet(Address::generate(&env))
    };
    let d = env.deployer();
    let account_wasm = d.upload_contract_wasm(account::WASM);
    let referee_wasm = d.upload_contract_wasm(referee::WASM);
    let tw_wasm = d.upload_contract_wasm(tw::wasm(&lineage));
    let factory = env.register(OtorgaFactory, (account_wasm, referee_wasm, tw_wasm, lineage.clone()));
    let client = Address::generate(&env);
    token::StellarAssetClient::new(&env, &sac.address()).mint(&client, &1_000_0000000);
    env.set_auths(&[]);
    Fx {
        env: env.clone(),
        lineage,
        factory,
        token: sac.address(),
        creator: Address::generate(&env),
        client,
        provider: Address::generate(&env),
        arbiter: Address::generate(&env),
    }
}

impl Fx {
    fn f(&self) -> OtorgaFactoryClient<'_> {
        OtorgaFactoryClient::new(&self.env, &self.factory)
    }
    fn terms(&self, local: bool) -> DealTerms {
        let env = &self.env;
        let mut ms = vec![
            env,
            MilestoneTerms { amount: AMOUNT, review_secs: 60, deadline: T0 + 3_600, settlement: Settlement::Token },
        ];
        if local {
            ms.push_back(MilestoneTerms {
                amount: 25_0000000,
                review_secs: 60,
                deadline: 0,
                settlement: Settlement::Local(LocalValue { currency: Symbol::new(env, "BRL"), amount: 100_0000000 }),
            });
        }
        DealTerms {
            title: String::from_str(env, "Landing page"),
            client: self.client.clone(),
            provider: self.provider.clone(),
            token: self.token.clone(),
            milestones: ms,
            arbiter: self.arbiter.clone(),
            reflector: Address::generate(env),
        }
    }
    fn signs(&self, who: &Address, f: &str, args: Vec<Val>) {
        self.env.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke { contract: &self.factory, fn_name: f, args, sub_invokes: &[] },
        }]);
    }
    fn create(&self, terms: &DealTerms, salt: &BytesN<32>) -> Deal {
        self.signs(
            &self.creator,
            "create_deal",
            (self.creator.clone(), terms.clone(), salt.clone()).into_val(&self.env),
        );
        self.f().create_deal(&self.creator, terms, salt)
    }
    fn bal(&self, a: &Address) -> i128 {
        token::Client::new(&self.env, &self.token).balance(a)
    }
}

fn salt(env: &Env, b: u8) -> BytesN<32> {
    BytesN::from_array(env, &[b; 32])
}

#[test]
fn create_deal_binds_escrow_account_and_referee() {
    for mainnet in [false, true] {
        let fx = setup(mainnet);
        let terms = fx.terms(true);
        let s = salt(&fx.env, 7);
        let predicted = fx.f().predict(&fx.creator, &terms, &s);
        let deal = fx.create(&terms, &s);
        assert_eq!((deal.account.clone(), deal.referee.clone()), predicted);

        // the escrow is a Trustless Work escrow with the Otorga role layout
        let e = Tw::new(&fx.env, &deal.escrow, &fx.lineage).get();
        for r in [&e.approver, &e.service_provider, &e.release_signer, &e.platform] {
            assert_eq!(*r, deal.account);
        }
        assert_eq!(e.dispute_resolver, deal.referee);
        assert_eq!(e.token, fx.token);
        assert_eq!(e.milestones.get(0).unwrap().receiver, fx.provider);
        assert_eq!(e.milestones.get(1).unwrap().receiver, deal.account, "local value is received by the account");

        // the account and referee know their deal
        let acc = account::Client::new(&fx.env, &deal.account);
        let (escrow, rf, _) = acc.binding();
        assert_eq!((escrow, rf), (deal.escrow.clone(), deal.referee.clone()));
        assert_eq!(acc.terms().title, terms.title);
        let rc = referee::Client::new(&fx.env, &deal.referee).config();
        assert_eq!((rc.account, rc.arbiter), (deal.account.clone(), fx.arbiter.clone()));

        // registry
        assert_eq!(fx.f().deal_count(), 1);
        assert_eq!(fx.f().deal(&0), Some(deal.clone()));
        assert_eq!(fx.f().deal(&1), None);
    }
}

#[test]
fn a_factory_deal_runs_its_clauses() {
    for mainnet in [false, true] {
        let fx = setup(mainnet);
        let deal = fx.create(&fx.terms(false), &salt(&fx.env, 1));
        fx.env.mock_all_auths();
        Tw::new(&fx.env, &deal.escrow, &fx.lineage).fund(&fx.client, AMOUNT);
        fx.env.set_auths(&[]);
        let acc = account::Client::new(&fx.env, &deal.account);
        let ev = String::from_str(&fx.env, "ipfs://bafy");
        fx.env.mock_auths(&[MockAuth {
            address: &fx.provider,
            invoke: &MockAuthInvoke {
                contract: &deal.account,
                fn_name: "submit",
                args: (0u32, ev.clone()).into_val(&fx.env),
                sub_invokes: &[],
            },
        }]);
        acc.submit(&0, &ev);
        fx.env.ledger().set_timestamp(T0 + 60);
        // native path against the compiled account wasm
        let e = account_auth_entry(
            &fx.env,
            &deal.account,
            1,
            account::Proof::Rule.into_val(&fx.env),
            &deal.escrow,
            "approve_milestone",
            (0u32, deal.account.clone()).into_val(&fx.env),
            Creds::V2,
        );
        fx.env.set_auths(&[e]);
        Tw::new(&fx.env, &deal.escrow, &fx.lineage).approve(0, &deal.account);
        fx.env.set_auths(&[]);
        acc.fire(&0);
        assert_eq!(fx.bal(&fx.provider), AMOUNT - AMOUNT * 30 / 10_000);
    }
}

#[test]
fn deals_are_numbered() {
    let fx = setup(false);
    let a = fx.create(&fx.terms(false), &salt(&fx.env, 1));
    let b = fx.create(&fx.terms(false), &salt(&fx.env, 2));
    assert_ne!(a.account, b.account);
    assert_eq!(fx.f().deal_count(), 2);
    assert_eq!(fx.f().deal(&1), Some(b));
    assert_eq!(Tw::new(&fx.env, &a.escrow, &fx.lineage).get().milestones.len(), 1);
}

#[test]
fn a_salt_is_used_once_per_creator_and_terms() {
    let fx = setup(false);
    let terms = fx.terms(false);
    fx.create(&terms, &salt(&fx.env, 3));
    let msg = failure(|| {
        fx.create(&terms, &salt(&fx.env, 3));
    });
    assert!(msg.contains("Error("), "{msg}");
    // another creator with the same salt gets other addresses
    let other = Address::generate(&fx.env);
    let t = fx.terms(false);
    assert_ne!(fx.f().predict(&other, &t, &salt(&fx.env, 3)), fx.f().predict(&fx.creator, &t, &salt(&fx.env, 3)));
}

/// An escrow created elsewhere (Trustless Work dApp, API, another app) naming given addresses.
fn foreign_escrow(fx: &Fx, account: &Address, referee: &Address, terms: &DealTerms) -> Address {
    let escrow = fx.env.register(tw::wasm(&fx.lineage), ());
    let mut ms = Vec::new(&fx.env);
    for m in terms.milestones.iter() {
        let receiver = if m.local().is_some() { account.clone() } else { terms.provider.clone() };
        ms.push_back(NewMilestone { amount: m.amount, receiver, description: String::from_str(&fx.env, "m") });
    }
    let roles = NewRoles {
        approver: account.clone(),
        service_provider: account.clone(),
        platform: account.clone(),
        release_signer: account.clone(),
        dispute_resolver: referee.clone(),
    };
    Tw::new(&fx.env, &escrow, &fx.lineage).initialize(
        &String::from_str(&fx.env, "dapp-123"),
        &terms.title,
        &String::from_str(&fx.env, "made in the Trustless Work dApp"),
        &roles,
        &terms.token,
        &ms,
    );
    escrow
}

#[test]
fn attach_binds_an_escrow_created_elsewhere() {
    for mainnet in [false, true] {
        let fx = setup(mainnet);
        let terms = fx.terms(true);
        let s = salt(&fx.env, 9);
        let (acc, rf) = fx.f().predict(&fx.creator, &terms, &s);
        let escrow = foreign_escrow(&fx, &acc, &rf, &terms);
        fx.signs(
            &fx.creator,
            "attach",
            (fx.creator.clone(), escrow.clone(), terms.clone(), s.clone()).into_val(&fx.env),
        );
        let deal = fx.f().attach(&fx.creator, &escrow, &terms, &s);
        assert_eq!(deal, Deal { account: acc.clone(), referee: rf, escrow: escrow.clone() });
        assert_eq!(account::Client::new(&fx.env, &acc).binding().0, escrow);
        assert_eq!(fx.f().deal_count(), 1);
    }
}

#[test]
fn attach_refuses_an_escrow_that_names_someone_else() {
    let fx = setup(false);
    let terms = fx.terms(false);
    let s = salt(&fx.env, 4);
    // the escrow names other addresses than predict(creator, terms, s)
    let escrow = foreign_escrow(&fx, &Address::generate(&fx.env), &Address::generate(&fx.env), &terms);
    fx.signs(&fx.creator, "attach", (fx.creator.clone(), escrow.clone(), terms.clone(), s.clone()).into_val(&fx.env));
    let msg = failure(|| {
        fx.f().attach(&fx.creator, &escrow, &terms, &s);
    });
    assert!(msg.contains("Error(Contract, #100)"), "{msg}");
    // and another creator cannot attach to an escrow predicted for this one
    let (acc, rf) = fx.f().predict(&fx.creator, &terms, &s);
    let escrow = foreign_escrow(&fx, &acc, &rf, &terms);
    let intruder = Address::generate(&fx.env);
    fx.signs(&intruder, "attach", (intruder.clone(), escrow.clone(), terms.clone(), s.clone()).into_val(&fx.env));
    let msg = failure(|| {
        fx.f().attach(&intruder, &escrow, &terms, &s);
    });
    assert!(msg.contains("Error(Contract, #100)"), "{msg}");
}

#[test]
fn only_the_creator_signs_for_a_deal() {
    let fx = setup(false);
    let terms = fx.terms(false);
    let s = salt(&fx.env, 5);
    assert!(fx.f().try_create_deal(&fx.creator, &terms, &s).is_err());
}

#[test]
fn the_predicted_addresses_commit_to_the_terms() {
    // an escrow funded for predict(creator, terms, salt) only binds under exactly those terms
    let fx = setup(false);
    let terms = fx.terms(false);
    let s = salt(&fx.env, 6);
    let (acc, rf) = fx.f().predict(&fx.creator, &terms, &s);
    let escrow = foreign_escrow(&fx, &acc, &rf, &terms);
    fx.env.mock_all_auths();
    Tw::new(&fx.env, &escrow, &fx.lineage).fund(&fx.client, AMOUNT);
    fx.env.set_auths(&[]);

    let mut other = terms.clone();
    let mut m = other.milestones.get(0).unwrap();
    m.review_secs = 30; // a shorter window chosen after funding
    other.milestones.set(0, m);
    assert_ne!(fx.f().predict(&fx.creator, &other, &s), (acc.clone(), rf.clone()));
    fx.signs(&fx.creator, "attach", (fx.creator.clone(), escrow.clone(), other.clone(), s.clone()).into_val(&fx.env));
    let msg = failure(|| {
        fx.f().attach(&fx.creator, &escrow, &other, &s);
    });
    assert!(msg.contains("Error(Contract, #100)"), "{msg}");

    fx.signs(&fx.creator, "attach", (fx.creator.clone(), escrow.clone(), terms.clone(), s.clone()).into_val(&fx.env));
    assert_eq!(fx.f().attach(&fx.creator, &escrow, &terms, &s).account, acc);
}

#[soroban_sdk::contract]
pub struct NotAnEscrow;

#[soroban_sdk::contractimpl]
impl NotAnEscrow {
    pub fn ping(_env: Env) {}
}

#[test]
fn attach_needs_trustless_works_wasm() {
    let fx = setup(false);
    let terms = fx.terms(false);
    let s = salt(&fx.env, 8);
    let fake = fx.env.register(NotAnEscrow, ());
    fx.signs(&fx.creator, "attach", (fx.creator.clone(), fake.clone(), terms.clone(), s.clone()).into_val(&fx.env));
    assert_eq!(
        fx.f().try_attach(&fx.creator, &fake, &terms, &s),
        Err(Ok(soroban_sdk::Error::from_contract_error(crate::Error::NotTrustlessWork as u32)))
    );
    // nor the other build's escrow
    let other_build = fx.env.register(tw::wasm(&Lineage::Mainnet), ());
    fx.signs(
        &fx.creator,
        "attach",
        (fx.creator.clone(), other_build.clone(), terms.clone(), s.clone()).into_val(&fx.env),
    );
    assert_eq!(
        fx.f().try_attach(&fx.creator, &other_build, &terms, &s),
        Err(Ok(soroban_sdk::Error::from_contract_error(crate::Error::NotTrustlessWork as u32)))
    );
    assert_eq!(fx.f().deal_count(), 0);
}
