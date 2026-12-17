//! A whole deal on the real Trustless Work V1 wasm (either build) and the real Reflector wasm.
//!
//! Mocked auth is used only while setting the deal up (minting, funding, oracle prices) and, in
//! the tests, for the human parties' own signatures. The account's own authorizations are real.
extern crate std;

use core::cell::Cell;

use otorga_common::testutils::{account_auth_entry, fund_g_account, Creds, TW_MAINNET_FEE};
use otorga_common::tw::{self, NewMilestone, NewRoles, Tw};
use otorga_common::{DealTerms, Lineage, LocalValue, MilestoneTerms, Settlement};
use soroban_sdk::testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke, StellarAssetContract};
use soroban_sdk::{token, vec, Address, Bytes, Env, IntoVal, String, Symbol, Val, Vec};

use otorga_account::{OtorgaAccount, OtorgaAccountClient, Proof};

pub mod reflector {
    soroban_sdk::contractimport!(file = "../fixtures/reflector_v7.wasm");
}

pub const T0: u64 = 1_800_000_000; // aligned to the oracle's 300 s resolution
pub const REVIEW: u64 = 3_600;
pub const DEADLINE: u64 = T0 + 86_400;
pub const AMOUNT: i128 = 100_0000000; // 100 USDC
pub const FX_ASSETS: [&str; 3] = ["BRL", "ARS", "XAU"];

#[derive(Clone, Copy, Debug)]
pub enum Net {
    Testnet,
    Mainnet,
}

pub const NETS: [Net; 2] = [Net::Testnet, Net::Mainnet];

pub struct Fx {
    pub env: Env,
    pub net: Net,
    pub lineage: Lineage,
    pub fee_to: Address,
    pub sac: StellarAssetContract,
    pub token: Address,
    pub client: Address,
    pub provider: Address,
    pub arbiter: Address,
    pub account: Address,
    pub referee: Address,
    pub escrow: Address,
    pub reflector: Address,
    pub oracle_admin: Address,
    pub terms: DealTerms,
    nonce: Cell<i64>,
}

pub fn token_ms() -> MilestoneTerms {
    MilestoneTerms { amount: AMOUNT, review_secs: REVIEW, deadline: DEADLINE, settlement: Settlement::Token }
}

pub fn local_ms(env: &Env, currency: &str, local_amount: i128, buffer: i128) -> MilestoneTerms {
    MilestoneTerms {
        amount: buffer,
        review_secs: REVIEW,
        deadline: DEADLINE,
        settlement: Settlement::Local(LocalValue { currency: Symbol::new(env, currency), amount: local_amount }),
    }
}

/// A funded deal with the given milestones (closures get the env to build local terms).
pub fn deal(net: Net, milestones: &dyn Fn(&Env) -> Vec<MilestoneTerms>) -> Fx {
    let env = Env::default();
    env.ledger().set_timestamp(T0);
    env.ledger().set_sequence_number(1_000);
    env.mock_all_auths(); // setup only

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token = sac.address();
    let (lineage, fee_to) = match net {
        Net::Testnet => {
            let fee = Address::generate(&env);
            (Lineage::Testnet(fee.clone()), fee)
        }
        Net::Mainnet => {
            let fee = Address::from_str(&env, TW_MAINNET_FEE);
            fund_g_account(&env, &fee, &sac);
            (Lineage::Mainnet, fee)
        }
    };
    let client = Address::generate(&env);
    let provider = Address::generate(&env);
    let arbiter = Address::generate(&env);
    token::StellarAssetClient::new(&env, &token).mint(&client, &1_000_000_0000000);

    let (reflector, oracle_admin) = oracle(&env);

    let account = Address::generate(&env);
    let referee = Address::generate(&env);
    let ms = milestones(&env);
    let terms = DealTerms {
        title: String::from_str(&env, "Logo for Café Valparaíso"),
        client: client.clone(),
        provider: provider.clone(),
        token: token.clone(),
        milestones: ms.clone(),
        arbiter: arbiter.clone(),
        reflector: reflector.clone(),
    };
    let escrow = env.register(tw::wasm(&lineage), ());
    init_escrow(&env, &escrow, &lineage, &account, &referee, &terms);
    env.register_at(
        &referee,
        otorga_referee::OtorgaReferee,
        (account.clone(), escrow.clone(), lineage.clone(), client.clone(), provider.clone(), arbiter.clone()),
    );
    env.register_at(&account, OtorgaAccount, (escrow.clone(), referee.clone(), lineage.clone(), terms.clone()));

    let total: i128 = ms.iter().map(|m| m.amount).sum();
    Tw::new(&env, &escrow, &lineage).fund(&client, total);
    env.set_auths(&[]); // enforcing from here on

    Fx {
        env,
        net,
        lineage,
        fee_to,
        sac,
        token,
        client,
        provider,
        arbiter,
        account,
        referee,
        escrow,
        reflector,
        oracle_admin,
        terms,
        nonce: Cell::new(0),
    }
}

/// `initialize_escrow` with the Otorga role layout: the account holds approver, service provider,
/// release signer and platform; the referee is the dispute resolver.
pub fn init_escrow(
    env: &Env,
    escrow: &Address,
    lineage: &Lineage,
    account: &Address,
    referee: &Address,
    terms: &DealTerms,
) {
    let mut ms = Vec::new(env);
    for (i, m) in terms.milestones.iter().enumerate() {
        let receiver = if m.local().is_some() { account.clone() } else { terms.provider.clone() };
        let _ = i;
        ms.push_back(NewMilestone { amount: m.amount, receiver, description: String::from_str(env, "milestone") });
    }
    let roles = NewRoles {
        approver: account.clone(),
        service_provider: account.clone(),
        platform: account.clone(),
        release_signer: account.clone(),
        dispute_resolver: referee.clone(),
    };
    Tw::new(env, escrow, lineage).initialize(
        &String::from_str(env, "otorga-test"),
        &terms.title,
        &String::from_str(env, "Otorga deal"),
        &roles,
        &terms.token,
        &ms,
    );
}

/// The real Reflector v7 wasm, configured like the FX feed (USD base, 14 decimals, 300 s rounds).
fn oracle(env: &Env) -> (Address, Address) {
    let admin = Address::generate(env);
    let id = env.register(reflector::WASM, ());
    let r = reflector::Client::new(env, &id);
    let mut assets = Vec::new(env);
    for a in FX_ASSETS {
        assets.push_back(reflector::Asset::Other(Symbol::new(env, a)));
    }
    r.config(&reflector::ConfigData {
        admin: admin.clone(),
        assets,
        base_asset: reflector::Asset::Other(Symbol::new(env, "USD")),
        cache_size: 0,
        decimals: 14,
        fee_config: reflector::FeeConfig::None,
        history_retention_period: 86_400_000,
        resolution: 300_000,
    });
    (id, admin)
}

impl Fx {
    pub fn acc(&self) -> OtorgaAccountClient<'_> {
        OtorgaAccountClient::new(&self.env, &self.account)
    }
    pub fn tw(&self) -> Tw<'_> {
        Tw::new(&self.env, &self.escrow, &self.lineage)
    }
    pub fn tk(&self) -> token::Client<'_> {
        token::Client::new(&self.env, &self.token)
    }
    pub fn bal(&self, who: &Address) -> i128 {
        self.tk().balance(who)
    }
    pub fn at(&self, t: u64) {
        self.env.ledger().set_timestamp(t);
        self.env.ledger().set_sequence_number(self.env.ledger().sequence() + 1);
    }
    pub fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }
    pub fn s(&self, v: &str) -> String {
        String::from_str(&self.env, v)
    }

    /// A human party signs exactly one call on the account (mocked G-signature, nothing else).
    pub fn as_party(&self, who: &Address, f: &str, args: Vec<Val>) {
        self.env.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke { contract: &self.account, fn_name: f, args, sub_invokes: &[] },
        }]);
    }

    pub fn submit(&self, i: u32) {
        let ev = self.s("ipfs://bafy-deliverable");
        self.as_party(&self.provider, "submit", (i, ev.clone()).into_val(&self.env));
        self.acc().submit(&i, &ev);
    }

    pub fn dispute(&self, i: u32, by: &Address) {
        let reason = self.s("not what we agreed");
        self.as_party(by, "dispute", (i, by.clone(), reason.clone()).into_val(&self.env));
        self.acc().dispute(&i, by, &reason);
    }

    /// Real auth entry for the account with `Proof::Rule` (no keys involved).
    pub fn rule_auth(&self, contract: &Address, f: &str, args: Vec<Val>) {
        self.rule_auth_creds(contract, f, args, Creds::V2);
    }

    pub fn rule_auth_creds(&self, contract: &Address, f: &str, args: Vec<Val>, creds: Creds) {
        let n = self.nonce.get() + 1;
        self.nonce.set(n);
        let e =
            account_auth_entry(&self.env, &self.account, n, Proof::Rule.into_val(&self.env), contract, f, args, creds);
        self.env.set_auths(&[e]);
    }

    pub fn next_nonce(&self) -> i64 {
        let n = self.nonce.get() + 1;
        self.nonce.set(n);
        n
    }

    /// Arguments of the escrow's release call for this lineage.
    pub fn release_args(&self, i: u32, fee: Option<&Address>) -> Vec<Val> {
        match &self.lineage {
            Lineage::Testnet(f) => (self.account.clone(), fee.unwrap_or(f).clone(), i).into_val(&self.env),
            Lineage::Mainnet => (self.account.clone(), i).into_val(&self.env),
        }
    }

    /// Keeper approves + releases milestone `i` by calling Trustless Work directly (native path).
    pub fn keeper_release(&self, i: u32) {
        self.rule_auth(&self.escrow, "approve_milestone", (i, self.account.clone()).into_val(&self.env));
        self.tw().approve(i, &self.account);
        self.rule_auth(&self.escrow, "release_milestone_funds", self.release_args(i, None));
        self.tw().release(i, &self.account);
    }

    /// Post an oracle price (USD per unit, 14 decimals) for the current 300 s round.
    pub fn price(&self, currency: &str, price: i128) {
        let r = reflector::Client::new(&self.env, &self.reflector);
        let idx = FX_ASSETS.iter().position(|a| *a == currency).expect("asset") as u32;
        let mut mask = [0u8; 32];
        mask[(idx / 8) as usize] |= 1 << (idx % 8);
        let ts = (self.now() / 300) * 300 * 1000;
        let upd = reflector::PriceUpdate { mask: Bytes::from_array(&self.env, &mask), prices: vec![&self.env, price] };
        self.env.mock_auths(&[MockAuth {
            address: &self.oracle_admin,
            invoke: &MockAuthInvoke {
                contract: &self.reflector,
                fn_name: "set_price",
                args: (upd.clone(), ts).into_val(&self.env),
                sub_invokes: &[],
            },
        }]);
        r.set_price(&upd, &ts);
        self.env.set_auths(&[]);
    }

    /// 0.3% Trustless Work fee on a release or resolution.
    pub fn net(amount: i128) -> i128 {
        amount - amount * 30 / 10_000
    }
}
