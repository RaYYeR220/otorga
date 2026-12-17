#![no_std]
//! # Otorga account
//!
//! *Quien calla, otorga.* A Soroban custom account that holds four roles of a Trustless Work V1
//! multi-release escrow (approver, service provider, release signer, platform) and lets the escrow
//! act by the clauses both parties agreed to:
//!
//! * **Review window** — once the provider submits milestone `i`, if the client neither approves
//!   nor disputes within `review_secs`, anyone may approve and release it.
//! * **Deadline** — if milestone `i` is not submitted by `deadline`, anyone may refund it to the
//!   client (through the referee, the escrow's dispute resolver).
//! * **Local value** — milestone `i` pays an exact local-currency amount at the live Reflector
//!   rate; the rest of the milestone goes back to the client, in the same transaction.
//!
//! Clauses fire two ways. A keeper can call Trustless Work's own `approve_milestone`,
//! `release_milestone_funds` or `dispute_milestone` directly: Trustless Work asks this account
//! for authorization and `__check_auth` grants it with `Proof::Rule` when the clause holds (no
//! keys involved). Or anyone calls `fire` / `expire` here and the account acts as itself.
//! Parties act through `submit`, `approve` and `dispute`.
use otorga_common::clients::RefereeClient;
use otorga_common::tw::Tw;
use otorga_common::{
    Action, DealTerms, Lineage, MilestoneState, MilestoneTerms, MAX_MILESTONES, TTL_EXTEND_TO, TTL_THRESHOLD,
};
use soroban_sdk::auth::{Context, CustomAccountInterface};
use soroban_sdk::crypto::Hash;
use soroban_sdk::xdr::ToXdr;
use soroban_sdk::{contract, contractimpl, contracttype, panic_with_error, token, Address, BytesN, Env, String, Vec};

mod auth;
mod errors;
mod events;
mod local;

pub use errors::Error;

/// The signature an Otorga account accepts. `Rule` carries no key material: the authority comes
/// from the clause being satisfied by the account's own state.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Proof {
    Rule,
}

#[contracttype]
#[derive(Clone)]
pub(crate) enum Key {
    Escrow,
    Referee,
    Lineage,
    Terms,
    TermsHash,
    Milestone(u32),
}

/// Per-milestone record; `expiring` marks a deadline dispute opened through the native path.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Record {
    pub submitted_at: u64,
    pub approved: bool,
    pub disputed: bool,
    pub released: bool,
    pub refunded: bool,
    pub expiring: bool,
}

pub(crate) fn terms(env: &Env) -> DealTerms {
    env.storage().instance().get(&Key::Terms).unwrap()
}

pub(crate) fn binding(env: &Env) -> (Address, Address, Lineage) {
    let s = env.storage().instance();
    (s.get(&Key::Escrow).unwrap(), s.get(&Key::Referee).unwrap(), s.get(&Key::Lineage).unwrap())
}

pub(crate) fn milestone(terms: &DealTerms, i: u32) -> Result<MilestoneTerms, Error> {
    terms.milestones.get(i).ok_or(Error::BadMilestone)
}

pub(crate) fn load(env: &Env, i: u32) -> Record {
    env.storage().persistent().get(&Key::Milestone(i)).unwrap_or_default()
}

pub(crate) fn save(env: &Env, i: u32, r: &Record) {
    let k = Key::Milestone(i);
    env.storage().persistent().set(&k, r);
    env.storage().persistent().extend_ttl(&k, TTL_THRESHOLD, TTL_EXTEND_TO);
}

fn bump(env: &Env) {
    env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
}

/// Review-window clause, on the account's own state.
pub(crate) fn review_rule(env: &Env, mt: &MilestoneTerms, r: &Record) -> Result<(), Error> {
    if r.released || r.refunded {
        return Err(Error::Closed);
    }
    if r.submitted_at == 0 {
        return Err(Error::NotSubmitted);
    }
    if r.disputed {
        return Err(Error::Disputed);
    }
    if env.ledger().timestamp() < r.submitted_at.saturating_add(mt.review_secs) {
        return Err(Error::WindowOpen);
    }
    Ok(())
}

/// Deadline clause, on the account's own state.
pub(crate) fn deadline_rule(env: &Env, mt: &MilestoneTerms, r: &Record) -> Result<(), Error> {
    if mt.deadline == 0 {
        return Err(Error::NoDeadline);
    }
    if env.ledger().timestamp() < mt.deadline {
        return Err(Error::DeadlineNotReached);
    }
    if r.released || r.refunded {
        return Err(Error::Closed);
    }
    if r.submitted_at != 0 {
        return Err(Error::AlreadySubmitted);
    }
    Ok(())
}

fn check_terms(env: &Env, terms: &DealTerms) {
    let n = terms.milestones.len();
    if n == 0 || n > MAX_MILESTONES {
        panic_with_error!(env, Error::BadTerms);
    }
    for m in terms.milestones.iter() {
        let local_ok = m.local().map(|l| l.amount > 0).unwrap_or(true);
        if m.amount <= 0 || !local_ok {
            panic_with_error!(env, Error::BadTerms);
        }
    }
}

/// The escrow must name this account in four roles and `referee` as dispute resolver, hold the
/// agreed token and milestones, and be untouched. This makes binding trustless: nobody can attach
/// an account to an escrow it does not control.
fn check_binding(env: &Env, escrow: &Address, referee: &Address, lineage: &Lineage, terms: &DealTerms) {
    let me = env.current_contract_address();
    let e = Tw::new(env, escrow, lineage).get();
    if e.approver != me || e.service_provider != me || e.release_signer != me || e.platform != me {
        panic_with_error!(env, Error::NotBound);
    }
    if e.dispute_resolver != *referee {
        panic_with_error!(env, Error::NotBound);
    }
    if e.token != terms.token || e.platform_fee != 0 || e.milestones.len() != terms.milestones.len() {
        panic_with_error!(env, Error::TermsMismatch);
    }
    for (m, t) in e.milestones.iter().zip(terms.milestones.iter()) {
        let receiver = if t.local().is_some() { me.clone() } else { terms.provider.clone() };
        if m.amount != t.amount || m.receiver != receiver || m.approved || m.disputed || m.released || m.resolved {
            panic_with_error!(env, Error::TermsMismatch);
        }
    }
}

/// Approve (if needed) and release milestone `i` as this account; settle local value.
fn pay_out(env: &Env, terms: &DealTerms, i: u32) -> Result<(), Error> {
    let (escrow, _, lineage) = binding(env);
    let mt = milestone(terms, i)?;
    // quote first: a missing or stale price must leave the escrow untouched
    let owed = match mt.local() {
        Some(lv) => Some(local::owed(env, &terms.reflector, &lv)?),
        None => None,
    };
    let me = env.current_contract_address();
    let tw = Tw::new(env, &escrow, &lineage);
    let m = tw.get().milestones.get(i).ok_or(Error::BadMilestone)?;
    if m.disputed {
        return Err(Error::Disputed);
    }
    if m.released || m.resolved {
        return Err(Error::Closed);
    }
    if !m.approved {
        tw.approve(i, &me);
        events::Approved { i }.publish(env);
    }
    let tk = token::Client::new(env, &terms.token);
    let (to_provider, to_client) = match owed {
        None => {
            let before = tk.balance(&terms.provider);
            tw.release(i, &me);
            (tk.balance(&terms.provider) - before, 0)
        }
        Some(owed) => {
            let before = tk.balance(&me);
            tw.release(i, &me);
            let received = tk.balance(&me) - before;
            local::split_and_pay(&tk, &me, terms, owed, received)
        }
    };
    events::Released { i, to_provider, to_client }.publish(env);
    Ok(())
}

#[contract]
pub struct OtorgaAccount;

#[contractimpl]
impl OtorgaAccount {
    /// Bind to `escrow` (whose roles must already name this account and `referee`) under `terms`.
    pub fn __constructor(env: Env, escrow: Address, referee: Address, lineage: Lineage, terms: DealTerms) {
        check_terms(&env, &terms);
        check_binding(&env, &escrow, &referee, &lineage, &terms);
        let hash: BytesN<32> = env.crypto().sha256(&terms.clone().to_xdr(&env)).into();
        let s = env.storage().instance();
        s.set(&Key::Escrow, &escrow);
        s.set(&Key::Referee, &referee);
        s.set(&Key::Lineage, &lineage);
        s.set(&Key::Terms, &terms);
        s.set(&Key::TermsHash, &hash);
        bump(&env);
    }

    /// Provider delivers milestone `i`: starts the review window and records the evidence on
    /// the escrow (status `submitted`).
    pub fn submit(env: Env, i: u32, evidence: String) -> Result<(), Error> {
        let t = terms(&env);
        t.provider.require_auth();
        let mt = milestone(&t, i)?;
        let mut r = load(&env, i);
        if r.released || r.refunded {
            return Err(Error::Closed);
        }
        if r.submitted_at != 0 {
            return Err(Error::AlreadySubmitted);
        }
        let now = env.ledger().timestamp();
        if mt.deadline != 0 && now >= mt.deadline {
            return Err(Error::DeadlinePassed);
        }
        let (escrow, _, lineage) = binding(&env);
        let me = env.current_contract_address();
        Tw::new(&env, &escrow, &lineage).submit(i, &String::from_str(&env, "submitted"), &evidence, &me);
        r.submitted_at = now;
        save(&env, i, &r);
        bump(&env);
        events::Submitted { i, at: now, evidence }.publish(&env);
        Ok(())
    }

    /// Client approves milestone `i` now: approve + release (+ local settlement).
    pub fn approve(env: Env, i: u32) -> Result<(), Error> {
        let t = terms(&env);
        t.client.require_auth();
        milestone(&t, i)?;
        let mut r = load(&env, i);
        if r.released || r.refunded {
            return Err(Error::Closed);
        }
        if r.disputed {
            return Err(Error::Disputed);
        }
        pay_out(&env, &t, i)?;
        r.approved = true;
        r.released = true;
        save(&env, i, &r);
        bump(&env);
        Ok(())
    }

    /// Client or provider objects to milestone `i`: stops the review window and opens the
    /// dispute on the escrow. The referee's arbiter rules from there.
    pub fn dispute(env: Env, i: u32, by: Address, reason: String) -> Result<(), Error> {
        by.require_auth();
        let t = terms(&env);
        if by != t.client && by != t.provider {
            return Err(Error::NotParty);
        }
        milestone(&t, i)?;
        let mut r = load(&env, i);
        if r.released || r.refunded {
            return Err(Error::Closed);
        }
        if r.disputed {
            return Err(Error::Disputed);
        }
        let (escrow, _, lineage) = binding(&env);
        let tw = Tw::new(&env, &escrow, &lineage);
        let m = tw.get().milestones.get(i).ok_or(Error::BadMilestone)?;
        if m.released || m.resolved {
            return Err(Error::Closed);
        }
        if !m.disputed {
            tw.dispute(i, &env.current_contract_address());
        }
        r.disputed = true;
        save(&env, i, &r);
        bump(&env);
        events::Disputed { i, by, reason }.publish(&env);
        Ok(())
    }

    /// Anyone: the review window of milestone `i` passed in silence → approve + release.
    pub fn fire(env: Env, i: u32) -> Result<(), Error> {
        let t = terms(&env);
        let mt = milestone(&t, i)?;
        let mut r = load(&env, i);
        review_rule(&env, &mt, &r)?;
        pay_out(&env, &t, i)?;
        r.approved = true;
        r.released = true;
        save(&env, i, &r);
        bump(&env);
        Ok(())
    }

    /// Anyone: milestone `i` missed its deadline undelivered → dispute it as approver and have the
    /// referee resolve it 100% back to the client.
    pub fn expire(env: Env, i: u32) -> Result<(), Error> {
        let t = terms(&env);
        let mt = milestone(&t, i)?;
        let mut r = load(&env, i);
        deadline_rule(&env, &mt, &r)?;
        let (escrow, referee, lineage) = binding(&env);
        let tw = Tw::new(&env, &escrow, &lineage);
        let m = tw.get().milestones.get(i).ok_or(Error::BadMilestone)?;
        if m.released || m.resolved {
            return Err(Error::Closed);
        }
        if !m.disputed {
            tw.dispute(i, &env.current_contract_address());
        }
        RefereeClient::new(&env, &referee).refund(&i, &m.amount);
        r.refunded = true;
        save(&env, i, &r);
        bump(&env);
        events::Expired { i, amount: m.amount }.publish(&env);
        Ok(())
    }

    pub fn terms(env: Env) -> DealTerms {
        terms(&env)
    }

    /// sha256 of the XDR of the terms both parties accepted.
    pub fn terms_hash(env: Env) -> BytesN<32> {
        env.storage().instance().get(&Key::TermsHash).unwrap()
    }

    /// `(escrow, referee, lineage)`.
    pub fn binding(env: Env) -> (Address, Address, Lineage) {
        binding(&env)
    }

    pub fn state(env: Env, i: u32) -> MilestoneState {
        let r = load(&env, i);
        MilestoneState {
            submitted_at: r.submitted_at,
            approved: r.approved,
            disputed: r.disputed,
            released: r.released,
            refunded: r.refunded,
        }
    }

    /// What a keeper can do at time `now`: `(i, Release)` once a review window passed in
    /// silence, `(i, Expire)` once a deadline passed undelivered.
    pub fn due(env: Env, now: u64) -> Vec<(u32, Action)> {
        let t = terms(&env);
        let (escrow, _, lineage) = binding(&env);
        let onchain = Tw::new(&env, &escrow, &lineage).get().milestones;
        let mut out = Vec::new(&env);
        for (i, mt) in t.milestones.iter().enumerate() {
            let i = i as u32;
            let r = load(&env, i);
            let m = onchain.get(i).unwrap();
            if r.released || r.refunded || m.released || m.resolved {
                continue;
            }
            if r.submitted_at != 0 {
                if !r.disputed && !m.disputed && now >= r.submitted_at.saturating_add(mt.review_secs) {
                    out.push_back((i, Action::Release));
                }
            } else if mt.deadline != 0 && now >= mt.deadline {
                out.push_back((i, Action::Expire));
            }
        }
        out
    }
}

#[contractimpl]
impl CustomAccountInterface for OtorgaAccount {
    type Signature = Proof;
    type Error = Error;

    #[allow(non_snake_case)]
    fn __check_auth(env: Env, _payload: Hash<32>, proof: Proof, contexts: Vec<Context>) -> Result<(), Error> {
        match proof {
            Proof::Rule => auth::check_rule(&env, &contexts),
        }
    }
}

#[cfg(test)]
extern crate self as otorga_account;
#[cfg(test)]
mod test;
