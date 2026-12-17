//! Adapter over the two deployed Trustless Work V1 multi-release builds.
//!
//! Both builds share the escrow layout; they differ in `release_milestone_funds`,
//! `resolve_milestone_dispute` and `withdraw_remaining_funds`, where the testnet build takes the
//! Trustless Work fee address as a parameter and the mainnet build has it hardcoded.
use soroban_sdk::{contracttype, vec, Address, Env, Map, String, Vec};

use crate::types::Lineage;

pub mod testnet {
    soroban_sdk::contractimport!(file = "../fixtures/tw_v1_multi_testnet.wasm");
}

pub mod mainnet {
    soroban_sdk::contractimport!(file = "../fixtures/tw_v1_multi_mainnet.wasm");
}

/// A Trustless Work milestone, lineage-independent.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TwMilestone {
    pub amount: i128,
    pub receiver: Address,
    pub status: String,
    pub approved: bool,
    pub disputed: bool,
    pub released: bool,
    pub resolved: bool,
}

/// A Trustless Work escrow, lineage-independent.
#[derive(Clone, Debug)]
pub struct TwEscrow {
    pub approver: Address,
    pub service_provider: Address,
    pub platform: Address,
    pub release_signer: Address,
    pub dispute_resolver: Address,
    pub token: Address,
    pub platform_fee: u32,
    pub milestones: Vec<TwMilestone>,
}

/// One milestone to create in a new escrow.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct NewMilestone {
    pub amount: i128,
    pub receiver: Address,
    pub description: String,
}

/// Roles to put in a new escrow.
#[derive(Clone, Debug)]
pub struct NewRoles {
    pub approver: Address,
    pub service_provider: Address,
    pub platform: Address,
    pub release_signer: Address,
    pub dispute_resolver: Address,
}

macro_rules! escrow_view {
    ($env:expr, $e:expr) => {{
        let e = $e;
        let mut milestones = Vec::new($env);
        for m in e.milestones.iter() {
            milestones.push_back(TwMilestone {
                amount: m.amount,
                receiver: m.receiver,
                status: m.status,
                approved: m.flags.approved,
                disputed: m.flags.disputed,
                released: m.flags.released,
                resolved: m.flags.resolved,
            });
        }
        TwEscrow {
            approver: e.roles.approver,
            service_provider: e.roles.service_provider,
            platform: e.roles.platform,
            release_signer: e.roles.release_signer,
            dispute_resolver: e.roles.dispute_resolver,
            token: e.trustline.address,
            platform_fee: e.platform_fee,
            milestones,
        }
    }};
}

macro_rules! new_escrow {
    ($m:ident, $env:expr, $engagement:expr, $title:expr, $description:expr, $roles:expr, $token:expr, $ms:expr) => {{
        let mut milestones = Vec::new($env);
        for m in $ms.iter() {
            milestones.push_back($m::Milestone {
                amount: m.amount,
                description: m.description,
                evidence: String::from_str($env, ""),
                flags: $m::Flags { approved: false, disputed: false, released: false, resolved: false },
                receiver: m.receiver,
                status: String::from_str($env, "pending"),
            });
        }
        $m::Escrow {
            engagement_id: $engagement,
            title: $title,
            description: $description,
            roles: $m::Roles {
                approver: $roles.approver.clone(),
                service_provider: $roles.service_provider.clone(),
                platform: $roles.platform.clone(),
                release_signer: $roles.release_signer.clone(),
                dispute_resolver: $roles.dispute_resolver.clone(),
            },
            platform_fee: 0,
            milestones,
            trustline: $m::Trustline { address: $token.clone() },
            receiver_memo: 0,
        }
    }};
}

/// A handle on one Trustless Work escrow.
pub struct Tw<'a> {
    env: &'a Env,
    escrow: Address,
    lineage: Lineage,
}

impl<'a> Tw<'a> {
    pub fn new(env: &'a Env, escrow: &Address, lineage: &Lineage) -> Self {
        Tw { env, escrow: escrow.clone(), lineage: lineage.clone() }
    }

    pub fn address(&self) -> &Address {
        &self.escrow
    }

    pub fn get(&self) -> TwEscrow {
        match &self.lineage {
            Lineage::Testnet(_) => escrow_view!(self.env, testnet::Client::new(self.env, &self.escrow).get_escrow()),
            Lineage::Mainnet => escrow_view!(self.env, mainnet::Client::new(self.env, &self.escrow).get_escrow()),
        }
    }

    pub fn approve(&self, i: u32, approver: &Address) {
        match &self.lineage {
            Lineage::Testnet(_) => testnet::Client::new(self.env, &self.escrow).approve_milestone(&i, approver),
            Lineage::Mainnet => mainnet::Client::new(self.env, &self.escrow).approve_milestone(&i, approver),
        }
    }

    pub fn release(&self, i: u32, release_signer: &Address) {
        match &self.lineage {
            Lineage::Testnet(fee) => {
                testnet::Client::new(self.env, &self.escrow).release_milestone_funds(release_signer, fee, &i)
            }
            Lineage::Mainnet => {
                mainnet::Client::new(self.env, &self.escrow).release_milestone_funds(release_signer, &i)
            }
        }
    }

    pub fn dispute(&self, i: u32, signer: &Address) {
        match &self.lineage {
            Lineage::Testnet(_) => testnet::Client::new(self.env, &self.escrow).dispute_milestone(&i, signer),
            Lineage::Mainnet => mainnet::Client::new(self.env, &self.escrow).dispute_milestone(&i, signer),
        }
    }

    pub fn submit(&self, i: u32, status: &String, evidence: &String, service_provider: &Address) {
        match &self.lineage {
            Lineage::Testnet(_) => {
                let u = testnet::MilestoneUpdate { index: i, status: status.clone(), evidence: Some(evidence.clone()) };
                testnet::Client::new(self.env, &self.escrow)
                    .change_milestone_status(&vec![self.env, u], service_provider)
            }
            Lineage::Mainnet => {
                let u = mainnet::MilestoneUpdate { index: i, status: status.clone(), evidence: Some(evidence.clone()) };
                mainnet::Client::new(self.env, &self.escrow)
                    .change_milestone_status(&vec![self.env, u], service_provider)
            }
        }
    }

    pub fn resolve(&self, i: u32, resolver: &Address, distributions: &Map<Address, i128>) {
        match &self.lineage {
            Lineage::Testnet(fee) => {
                testnet::Client::new(self.env, &self.escrow).resolve_milestone_dispute(resolver, &i, fee, distributions)
            }
            Lineage::Mainnet => {
                mainnet::Client::new(self.env, &self.escrow).resolve_milestone_dispute(resolver, &i, distributions)
            }
        }
    }

    /// `fund_escrow` with the escrow's current properties as the expected escrow.
    pub fn fund(&self, signer: &Address, amount: i128) {
        match &self.lineage {
            Lineage::Testnet(_) => {
                let c = testnet::Client::new(self.env, &self.escrow);
                c.fund_escrow(signer, &c.get_escrow(), &amount)
            }
            Lineage::Mainnet => {
                let c = mainnet::Client::new(self.env, &self.escrow);
                c.fund_escrow(signer, &c.get_escrow(), &amount)
            }
        }
    }

    pub fn extend_ttl(&self, platform: &Address, ledgers: u32) {
        match &self.lineage {
            Lineage::Testnet(_) => testnet::Client::new(self.env, &self.escrow).extend_contract_ttl(platform, &ledgers),
            Lineage::Mainnet => mainnet::Client::new(self.env, &self.escrow).extend_contract_ttl(platform, &ledgers),
        }
    }

    /// `initialize_escrow` on a freshly deployed escrow instance (platform fee 0).
    pub fn initialize(
        &self,
        engagement_id: &String,
        title: &String,
        description: &String,
        roles: &NewRoles,
        token: &Address,
        milestones: &Vec<NewMilestone>,
    ) {
        match &self.lineage {
            Lineage::Testnet(_) => {
                let e = new_escrow!(
                    testnet,
                    self.env,
                    engagement_id.clone(),
                    title.clone(),
                    description.clone(),
                    roles,
                    token,
                    milestones
                );
                testnet::Client::new(self.env, &self.escrow).initialize_escrow(&e);
            }
            Lineage::Mainnet => {
                let e = new_escrow!(
                    mainnet,
                    self.env,
                    engagement_id.clone(),
                    title.clone(),
                    description.clone(),
                    roles,
                    token,
                    milestones
                );
                mainnet::Client::new(self.env, &self.escrow).initialize_escrow(&e);
            }
        }
    }
}

/// The Trustless Work escrow wasm for a lineage (test fixture).
#[cfg(any(test, feature = "testutils"))]
pub fn wasm(lineage: &Lineage) -> &'static [u8] {
    match lineage {
        Lineage::Testnet(_) => testnet::WASM,
        Lineage::Mainnet => mainnet::WASM,
    }
}
