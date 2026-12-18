//! Cross-contract interfaces between the account and its referee.
use soroban_sdk::{contractclient, Env};

use crate::types::{DealTerms, MilestoneState};

#[contractclient(name = "RefereeClient")]
pub trait RefereeInterface {
    /// Resolve the disputed milestone `i` with `amount` back to the client. Account only.
    fn refund(env: Env, i: u32, amount: i128);
}

#[contractclient(name = "AccountClient")]
pub trait AccountInterface {
    fn state(env: Env, i: u32) -> MilestoneState;
    fn terms(env: Env) -> DealTerms;
}
