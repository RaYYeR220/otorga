//! Test helpers shared by the Otorga contract crates.
extern crate std;

use soroban_sdk::xdr::{
    InvokeContractArgs, ScAddress, ScSymbol, ScVal, SorobanAddressCredentials, SorobanAuthorizationEntry,
    SorobanAuthorizedFunction, SorobanAuthorizedInvocation, SorobanCredentials, VecM,
};
use soroban_sdk::{Address, Env, TryFromVal, Val, Vec};

/// Which address-credential flavour to put in an auth entry.
#[derive(Clone, Copy, Debug)]
pub enum Creds {
    /// Classic `SOROBAN_CREDENTIALS_ADDRESS`.
    V1,
    /// Protocol 30 address-bound `SOROBAN_CREDENTIALS_ADDRESS_V2` (what RPC simulation returns today).
    V2,
}

/// A real authorization entry for a custom account: address credentials with `signature` as the
/// account's proof, rooted at `contract.fn_name(args)`. The host runs the account's `__check_auth`.
pub fn account_auth_entry(
    env: &Env,
    account: &Address,
    nonce: i64,
    signature: Val,
    contract: &Address,
    fn_name: &str,
    args: Vec<Val>,
    creds: Creds,
) -> SorobanAuthorizationEntry {
    let args: std::vec::Vec<ScVal> = args.iter().map(|v| ScVal::try_from_val(env, &v).unwrap()).collect();
    let address_creds = SorobanAddressCredentials {
        address: ScAddress::from(account),
        nonce,
        signature_expiration_ledger: env.ledger().sequence() + 100,
        signature: ScVal::try_from_val(env, &signature).unwrap(),
    };
    SorobanAuthorizationEntry {
        credentials: match creds {
            Creds::V1 => SorobanCredentials::Address(address_creds),
            Creds::V2 => SorobanCredentials::AddressV2(address_creds),
        },
        root_invocation: SorobanAuthorizedInvocation {
            function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
                contract_address: ScAddress::from(contract),
                function_name: ScSymbol(fn_name.try_into().unwrap()),
                args: args.try_into().unwrap(),
            }),
            sub_invocations: VecM::default(),
        },
    }
}

/// Run `f`, expect it to fail, and return the host's diagnostic message so a test can assert on
/// the exact reason (a `try_` call through a wasm contract only reports `Abort`).
pub fn failure<F: FnOnce()>(f: F) -> std::string::String {
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(f));
    let p = r.expect_err("expected the call to fail");
    p.downcast_ref::<std::string::String>()
        .cloned()
        .or_else(|| p.downcast_ref::<&str>().map(|s| std::string::String::from(*s)))
        .unwrap_or_default()
}

/// The `__check_auth` error reported for `account` in a failed host call, e.g. `Error(Contract, #105)`.
pub fn auth_error(msg: &str) -> Option<std::string::String> {
    let line = msg.lines().find(|l| l.contains("failed account authentication with error"))?;
    let at = line.rfind("Error(")?;
    let end = line[at..].find(')')? + at + 1;
    Some(line[at..end].into())
}

/// Give a classic `G…` address an account entry and an authorized trustline for a Stellar asset,
/// so the asset contract can pay it (the mainnet Trustless Work build pays its hardcoded fee
/// account, a `G…` address).
pub fn fund_g_account(env: &Env, address: &Address, sac: &soroban_sdk::testutils::StellarAssetContract) {
    use soroban_sdk::xdr;
    use std::rc::Rc;
    let account_id = match ScAddress::from(address) {
        ScAddress::Account(a) => a,
        other => panic!("not an account address: {other:?}"),
    };
    let put = |key: xdr::LedgerKey, data: xdr::LedgerEntryData| {
        let entry = xdr::LedgerEntry { data, last_modified_ledger_seq: 0, ext: xdr::LedgerEntryExt::V0 };
        env.host().add_ledger_entry(&Rc::new(key), &Rc::new(entry), None).unwrap();
    };
    put(
        xdr::LedgerKey::Account(xdr::LedgerKeyAccount { account_id: account_id.clone() }),
        xdr::LedgerEntryData::Account(xdr::AccountEntry {
            account_id: account_id.clone(),
            balance: 0,
            flags: 0,
            home_domain: Default::default(),
            inflation_dest: None,
            num_sub_entries: 0,
            seq_num: xdr::SequenceNumber(0),
            thresholds: xdr::Thresholds([1; 4]),
            signers: xdr::VecM::default(),
            ext: xdr::AccountEntryExt::V0,
        }),
    );
    let asset = match sac.asset() {
        xdr::Asset::Native => xdr::TrustLineAsset::Native,
        xdr::Asset::CreditAlphanum4(a) => xdr::TrustLineAsset::CreditAlphanum4(a),
        xdr::Asset::CreditAlphanum12(a) => xdr::TrustLineAsset::CreditAlphanum12(a),
    };
    put(
        xdr::LedgerKey::Trustline(xdr::LedgerKeyTrustLine { account_id: account_id.clone(), asset: asset.clone() }),
        xdr::LedgerEntryData::Trustline(xdr::TrustLineEntry {
            account_id,
            asset,
            balance: 0,
            limit: i64::MAX,
            flags: xdr::TrustLineFlags::AuthorizedFlag as u32,
            ext: xdr::TrustLineEntryExt::V0,
        }),
    );
}

/// Trustless Work's hardcoded fee account on the mainnet build.
pub const TW_MAINNET_FEE: &str = "GBWWSOATPLIC72ZBOIM7WJCT7VCAHNWW4QUBZ2H4FORMCCIUM5ZVKSZN";
