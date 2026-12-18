#![no_std]
//! # Otorga factory
//!
//! Creates a deal in one transaction: a Trustless Work V1 multi-release escrow deployed from
//! Trustless Work's own installed wasm (so indexers and the Trustless Work viewer see a normal
//! Trustless Work escrow), its Otorga account and its Otorga referee. The account's constructor
//! checks the escrow's roles, so a deal can only come out bound correctly.
//!
//! For escrows created elsewhere (Trustless Work dApp or API, another app): `predict` gives the
//! account and referee addresses to name in the escrow's roles, then `attach` deploys them. The
//! addresses commit to the creator, the exact terms and a salt: whoever funds an escrow naming
//! them knows which clauses will bind it.
use otorga_common::tw::{NewMilestone, NewRoles, Tw};
use otorga_common::{Deal, DealTerms, Lineage, TTL_EXTEND_TO, TTL_THRESHOLD};
use soroban_sdk::xdr::ToXdr;
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address, Bytes, BytesN, Env,
    Executable, String, Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// `attach` needs an instance of the Trustless Work wasm this factory deploys.
    NotTrustlessWork = 300,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub account_wasm: BytesN<32>,
    pub referee_wasm: BytesN<32>,
    pub tw_wasm: BytesN<32>,
    pub lineage: Lineage,
}

#[contracttype]
enum Key {
    Config,
    Count,
    Deal(u32),
}

#[contractevent(topics = ["otorga", "deal"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DealCreated {
    #[topic]
    pub index: u32,
    pub account: Address,
    pub referee: Address,
    pub escrow: Address,
    pub creator: Address,
}

const ESCROW: u8 = 0;
const ACCOUNT: u8 = 1;
const REFEREE: u8 = 2;

fn config(env: &Env) -> Config {
    env.storage().instance().get(&Key::Config).unwrap()
}

/// Per-contract deploy salt: sha256(creator ‖ sha256(terms) ‖ salt ‖ tag). The creator stops
/// anyone from front-running an integrator's `attach`; the terms hash stops the creator from
/// choosing other clauses after the escrow was funded.
fn derive(env: &Env, creator: &Address, terms: &DealTerms, salt: &BytesN<32>, tag: u8) -> BytesN<32> {
    let terms_hash: BytesN<32> = env.crypto().sha256(&terms.clone().to_xdr(env)).into();
    let mut b = Bytes::new(env);
    b.append(&creator.clone().to_xdr(env));
    b.append(&Bytes::from(terms_hash));
    b.append(&Bytes::from(salt.clone()));
    b.push_back(tag);
    env.crypto().sha256(&b).into()
}

/// `prefix` followed by the decimal digits of `n`.
fn label(env: &Env, prefix: &str, n: u32) -> String {
    let mut buf = [0u8; 32];
    let p = prefix.as_bytes();
    buf[..p.len()].copy_from_slice(p);
    let mut digits = [0u8; 10];
    let mut k = 0;
    let mut v = n;
    loop {
        digits[k] = b'0' + (v % 10) as u8;
        k += 1;
        v /= 10;
        if v == 0 {
            break;
        }
    }
    let mut len = p.len();
    while k > 0 {
        k -= 1;
        buf[len] = digits[k];
        len += 1;
    }
    String::from_bytes(env, &buf[..len])
}

fn record(env: &Env, creator: &Address, deal: &Deal) {
    let s = env.storage().instance();
    let index: u32 = s.get(&Key::Count).unwrap_or(0);
    env.storage().persistent().set(&Key::Deal(index), deal);
    env.storage().persistent().extend_ttl(&Key::Deal(index), TTL_THRESHOLD, TTL_EXTEND_TO);
    s.set(&Key::Count, &(index + 1));
    s.extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    DealCreated {
        index,
        account: deal.account.clone(),
        referee: deal.referee.clone(),
        escrow: deal.escrow.clone(),
        creator: creator.clone(),
    }
    .publish(env);
}

/// Deploy the referee, then the account (whose constructor checks the escrow's roles).
fn deploy_pair(
    env: &Env,
    c: &Config,
    creator: &Address,
    escrow: &Address,
    terms: &DealTerms,
    salt: &BytesN<32>,
) -> Deal {
    let deployer = env.deployer();
    let account = deployer.with_current_contract(derive(env, creator, terms, salt, ACCOUNT)).deployed_address();
    let referee = deployer.with_current_contract(derive(env, creator, terms, salt, REFEREE)).deploy_v2(
        c.referee_wasm.clone(),
        (
            account.clone(),
            escrow.clone(),
            c.lineage.clone(),
            terms.client.clone(),
            terms.provider.clone(),
            terms.arbiter.clone(),
        ),
    );
    let account = deployer
        .with_current_contract(derive(env, creator, terms, salt, ACCOUNT))
        .deploy_v2(c.account_wasm.clone(), (escrow.clone(), referee.clone(), c.lineage.clone(), terms.clone()));
    Deal { account, referee, escrow: escrow.clone() }
}

#[contract]
pub struct OtorgaFactory;

#[contractimpl]
impl OtorgaFactory {
    /// `tw_wasm` is Trustless Work's installed V1 multi-release wasm for `lineage`.
    pub fn __constructor(
        env: Env,
        account_wasm: BytesN<32>,
        referee_wasm: BytesN<32>,
        tw_wasm: BytesN<32>,
        lineage: Lineage,
    ) {
        let c = Config { account_wasm, referee_wasm, tw_wasm, lineage };
        env.storage().instance().set(&Key::Config, &c);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    /// Deploy the escrow, its referee and its account for `terms`. Fund it afterwards with
    /// Trustless Work's `fund_escrow` (anyone may).
    pub fn create_deal(env: Env, creator: Address, terms: DealTerms, salt: BytesN<32>) -> Deal {
        creator.require_auth();
        let c = config(&env);
        let (account, referee) = Self::predict(env.clone(), creator.clone(), terms.clone(), salt.clone());
        let escrow = env
            .deployer()
            .with_current_contract(derive(&env, &creator, &terms, &salt, ESCROW))
            .deploy_v2(c.tw_wasm.clone(), ());

        let mut milestones = Vec::new(&env);
        for (n, m) in terms.milestones.iter().enumerate() {
            let receiver = if m.local().is_some() { account.clone() } else { terms.provider.clone() };
            milestones.push_back(NewMilestone {
                amount: m.amount,
                receiver,
                description: label(&env, "Milestone ", n as u32 + 1),
            });
        }
        let roles = NewRoles {
            approver: account.clone(),
            service_provider: account.clone(),
            platform: account.clone(),
            release_signer: account.clone(),
            dispute_resolver: referee.clone(),
        };
        let index: u32 = env.storage().instance().get(&Key::Count).unwrap_or(0);
        Tw::new(&env, &escrow, &c.lineage).initialize(
            &label(&env, "otorga-", index),
            &terms.title,
            &String::from_str(&env, "Otorga deal: review-window, deadline and local-value clauses"),
            &roles,
            &terms.token,
            &milestones,
        );
        let deal = deploy_pair(&env, &c, &creator, &escrow, &terms, &salt);
        record(&env, &creator, &deal);
        deal
    }

    /// `(account, referee)` that `create_deal` / `attach` deploy for `creator`, `terms` and `salt`.
    /// An escrow created elsewhere names these in its roles.
    pub fn predict(env: Env, creator: Address, terms: DealTerms, salt: BytesN<32>) -> (Address, Address) {
        let d = env.deployer();
        (
            d.with_current_contract(derive(&env, &creator, &terms, &salt, ACCOUNT)).deployed_address(),
            d.with_current_contract(derive(&env, &creator, &terms, &salt, REFEREE)).deployed_address(),
        )
    }

    /// Bind an Otorga account and referee to an escrow created elsewhere, whose roles already name
    /// `predict(creator, terms, salt)`. The account's constructor refuses anything else.
    pub fn attach(env: Env, creator: Address, escrow: Address, terms: DealTerms, salt: BytesN<32>) -> Deal {
        creator.require_auth();
        let c = config(&env);
        if escrow.executable() != Some(Executable::Wasm(c.tw_wasm.clone())) {
            panic_with_error!(&env, Error::NotTrustlessWork);
        }
        let deal = deploy_pair(&env, &c, &creator, &escrow, &terms, &salt);
        record(&env, &creator, &deal);
        deal
    }

    pub fn deal_count(env: Env) -> u32 {
        env.storage().instance().get(&Key::Count).unwrap_or(0)
    }

    pub fn deal(env: Env, index: u32) -> Option<Deal> {
        env.storage().persistent().get(&Key::Deal(index))
    }

    pub fn config(env: Env) -> Config {
        config(&env)
    }
}

#[cfg(test)]
mod test;
