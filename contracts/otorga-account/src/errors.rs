use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// The escrow's roles do not name this account (approver, service provider, release signer,
    /// platform) and its referee (dispute resolver).
    NotBound = 100,
    /// The escrow's token, milestone amounts or receivers differ from the terms.
    TermsMismatch = 101,
    BadMilestone = 102,
    NotSubmitted = 103,
    AlreadySubmitted = 104,
    /// The review window is still open.
    WindowOpen = 105,
    Disputed = 106,
    DeadlinePassed = 107,
    DeadlineNotReached = 108,
    NoDeadline = 109,
    /// Already released, refunded or resolved.
    Closed = 110,
    NotParty = 111,
    // native (`__check_auth`) path
    BadContext = 112,
    NotEscrow = 113,
    FnNotAllowed = 114,
    BadArgs = 115,
    NotSelf = 116,
    BadFeeAddress = 117,
    /// Local-value milestones settle through `fire`/`approve`, never through a direct release.
    LocalViaFire = 118,
    // local-value settlement
    NoPrice = 119,
    StalePrice = 120,
    BadPrice = 121,
    BadTerms = 122,
    /// The escrow is not an instance of Trustless Work's wasm for this lineage.
    NotTrustlessWork = 123,
    NothingToClaim = 124,
}
