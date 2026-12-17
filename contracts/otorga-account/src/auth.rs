//! Native clause path: Trustless Work asks this account to authorize one of its own calls and the
//! account answers from its own state. Trustless Work is the caller here, so its state cannot be
//! read (Soroban forbids re-entry); every clause is checked on the account's own records.
use otorga_common::Lineage;
use soroban_sdk::auth::Context;
use soroban_sdk::{Address, Env, Symbol, TryFromVal, Val, Vec};

use crate::{binding, deadline_rule, load, milestone, review_rule, save, terms, Error};

fn arg<T: TryFromVal<Env, Val>>(env: &Env, args: &Vec<Val>, n: u32) -> Result<T, Error> {
    let v = args.get(n).ok_or(Error::BadArgs)?;
    T::try_from_val(env, &v).map_err(|_| Error::BadArgs)
}

fn is_self(env: &Env, args: &Vec<Val>, n: u32) -> Result<(), Error> {
    let a: Address = arg(env, args, n)?;
    if a != env.current_contract_address() {
        return Err(Error::NotSelf);
    }
    Ok(())
}

/// `Proof::Rule`: allow only calls on the bound escrow that a clause allows right now.
///
/// * `approve_milestone(i, self)` and `release_milestone_funds(self, [fee,] i)` — review window
///   passed in silence; token-settled milestones only (local value settles through `fire`); on the
///   testnet build the fee address must be the official one.
/// * `dispute_milestone(i, self)` — deadline passed with nothing submitted (then `expire`).
/// * `extend_contract_ttl(self, ledgers)` — housekeeping, always allowed.
pub fn check_rule(env: &Env, contexts: &Vec<Context>) -> Result<(), Error> {
    let (escrow, _, lineage) = binding(env);
    let t = terms(env);
    for ctx in contexts.iter() {
        let c = match ctx {
            Context::Contract(c) => c,
            _ => return Err(Error::BadContext),
        };
        if c.contract != escrow {
            return Err(Error::NotEscrow);
        }
        let f = c.fn_name;
        if f == Symbol::new(env, "approve_milestone") {
            let i: u32 = arg(env, &c.args, 0)?;
            is_self(env, &c.args, 1)?;
            let mt = milestone(&t, i)?;
            if mt.local().is_some() {
                return Err(Error::LocalViaFire);
            }
            let mut r = load(env, i);
            review_rule(env, &mt, &r)?;
            r.approved = true;
            save(env, i, &r);
        } else if f == Symbol::new(env, "release_milestone_funds") {
            is_self(env, &c.args, 0)?;
            let i: u32 = match &lineage {
                Lineage::Testnet(fee) => {
                    let given: Address = arg(env, &c.args, 1)?;
                    if given != *fee {
                        return Err(Error::BadFeeAddress);
                    }
                    arg(env, &c.args, 2)?
                }
                Lineage::Mainnet => arg(env, &c.args, 1)?,
            };
            let mt = milestone(&t, i)?;
            if mt.local().is_some() {
                return Err(Error::LocalViaFire);
            }
            let mut r = load(env, i);
            review_rule(env, &mt, &r)?;
            r.approved = true;
            r.released = true;
            save(env, i, &r);
        } else if f == Symbol::new(env, "dispute_milestone") {
            let i: u32 = arg(env, &c.args, 0)?;
            is_self(env, &c.args, 1)?;
            let mt = milestone(&t, i)?;
            let mut r = load(env, i);
            deadline_rule(env, &mt, &r)?;
            r.expiring = true;
            save(env, i, &r);
        } else if f == Symbol::new(env, "extend_contract_ttl") {
            is_self(env, &c.args, 0)?;
            let _: u32 = arg(env, &c.args, 1)?;
        } else {
            return Err(Error::FnNotAllowed);
        }
    }
    Ok(())
}
