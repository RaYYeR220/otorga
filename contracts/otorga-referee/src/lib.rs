#![no_std]
//! # Otorga referee
//!
//! The dispute resolver of an Otorga escrow. Trustless Work V1 has no refund primitive and does
//! not let the dispute resolver open a dispute, so refunds take two roles: the Otorga account
//! (approver) opens the dispute, the referee (resolver) resolves it. The referee does exactly two
//! things:
//!
//! * `refund` — on its account's word (deadline missed, nothing delivered), resolve the milestone
//!   100% back to the client;
//! * `rule` — forward the named arbiter's split for a milestone a party disputed.
use otorga_common::clients::AccountClient;
use otorga_common::tw::Tw;
use otorga_common::{Lineage, TTL_EXTEND_TO, TTL_THRESHOLD};
use soroban_sdk::{contract, contracterror, contractevent, contractimpl, contracttype, Address, Env, Map};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    BadMilestone = 200,
    /// `rule` needs a milestone that a party disputed through the account.
    NotDisputed = 201,
    Closed = 202,
    BadSplit = 203,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub account: Address,
    pub escrow: Address,
    pub lineage: Lineage,
    pub client: Address,
    pub provider: Address,
    pub arbiter: Address,
}

#[contracttype]
enum Key {
    Config,
}

#[contractevent(topics = ["otorga", "refunded"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Refunded {
    #[topic]
    pub i: u32,
    pub amount: i128,
}

#[contractevent(topics = ["otorga", "ruled"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Ruled {
    #[topic]
    pub i: u32,
    pub to_provider: i128,
    pub to_client: i128,
}

fn config(env: &Env) -> Config {
    env.storage().instance().get(&Key::Config).unwrap()
}

#[contract]
pub struct OtorgaReferee;

#[contractimpl]
impl OtorgaReferee {
    pub fn __constructor(
        env: Env,
        account: Address,
        escrow: Address,
        lineage: Lineage,
        client: Address,
        provider: Address,
        arbiter: Address,
    ) {
        let c = Config { account, escrow, lineage, client, provider, arbiter };
        env.storage().instance().set(&Key::Config, &c);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
    }

    pub fn config(env: Env) -> Config {
        config(&env)
    }

    /// Resolve disputed milestone `i` with `amount` to the client. Only the account may ask; it
    /// does so from `expire`, as the direct caller.
    pub fn refund(env: Env, i: u32, amount: i128) {
        let c = config(&env);
        c.account.require_auth();
        let me = env.current_contract_address();
        let mut d = Map::new(&env);
        d.set(c.client.clone(), amount);
        Tw::new(&env, &c.escrow, &c.lineage).resolve(i, &me, &d);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Refunded { i, amount }.publish(&env);
    }

    /// The arbiter's ruling on a milestone a party disputed: `to_provider` to the provider, the
    /// rest of the milestone to the client (the Trustless Work fee is taken from each share).
    pub fn rule(env: Env, i: u32, to_provider: i128) -> Result<(), Error> {
        let c = config(&env);
        c.arbiter.require_auth();
        if !AccountClient::new(&env, &c.account).state(&i).disputed {
            return Err(Error::NotDisputed);
        }
        let tw = Tw::new(&env, &c.escrow, &c.lineage);
        let m = tw.get().milestones.get(i).ok_or(Error::BadMilestone)?;
        if m.released || m.resolved {
            return Err(Error::Closed);
        }
        if !m.disputed {
            return Err(Error::NotDisputed);
        }
        if to_provider < 0 || to_provider > m.amount {
            return Err(Error::BadSplit);
        }
        let to_client = m.amount - to_provider;
        let mut d = Map::new(&env);
        if to_provider > 0 {
            d.set(c.provider.clone(), to_provider);
        }
        if to_client > 0 {
            d.set(c.client.clone(), to_client);
        }
        tw.resolve(i, &env.current_contract_address(), &d);
        env.storage().instance().extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Ruled { i, to_provider, to_client }.publish(&env);
        Ok(())
    }
}

#[cfg(test)]
extern crate self as otorga_referee;
#[cfg(test)]
mod test;
