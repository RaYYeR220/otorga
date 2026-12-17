use soroban_sdk::{contracttype, Address, String, Symbol, Vec};

/// A milestone priced in a local currency (or gold). `amount` uses 7 decimals,
/// `currency` is the Reflector FX symbol (`BRL`, `ARS`, `MXN`, `TRY`, `CLP`, `XAU`…).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LocalValue {
    pub currency: Symbol,
    pub amount: i128,
}

/// How a milestone pays out: the token amount as is, or an exact local-currency value.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Settlement {
    Token,
    Local(LocalValue),
}

/// The clauses attached to one milestone.
///
/// * `amount` — what the Trustless Work milestone holds, in the escrow token. For a local-value
///   milestone this is the buffer the client funds; the provider is paid the local amount out of it.
/// * `review_secs` — review window that starts when the provider submits. Silence for that long
///   counts as approval.
/// * `deadline` — unix seconds; if nothing is submitted by then the milestone is refunded. `0` = none.
/// * `settlement` — `Token`, or `Local` to pay an exact local-currency amount at the live Reflector
///   rate (the rest of the milestone goes back to the client).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MilestoneTerms {
    pub amount: i128,
    pub review_secs: u64,
    pub deadline: u64,
    pub settlement: Settlement,
}

impl MilestoneTerms {
    pub fn local(&self) -> Option<LocalValue> {
        match &self.settlement {
            Settlement::Token => None,
            Settlement::Local(v) => Some(v.clone()),
        }
    }
}

/// Everything both sides agree to. Fixed at creation; the account stores its sha256.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DealTerms {
    pub title: String,
    pub client: Address,
    pub provider: Address,
    pub token: Address,
    pub milestones: Vec<MilestoneTerms>,
    pub arbiter: Address,
    pub reflector: Address,
}

/// Which Trustless Work V1 build the escrow runs. The testnet build takes the Trustless Work fee
/// address as a call parameter, the mainnet build has it hardcoded.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Lineage {
    Testnet(Address),
    Mainnet,
}

/// Per-milestone state kept by the account. `submitted_at == 0` means not submitted.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct MilestoneState {
    pub submitted_at: u64,
    pub approved: bool,
    pub disputed: bool,
    pub released: bool,
    pub refunded: bool,
}

/// What a keeper can do for a milestone right now.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Action {
    Release,
    Expire,
}

/// The three contracts behind one deal.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Deal {
    pub account: Address,
    pub referee: Address,
    pub escrow: Address,
}
