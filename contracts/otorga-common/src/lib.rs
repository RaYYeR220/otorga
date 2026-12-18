#![no_std]
//! Shared types and the Trustless Work V1 adapter for the Otorga contracts.
pub mod clients;
pub mod tw;
pub mod types;

#[cfg(any(test, feature = "testutils"))]
pub mod testutils;

pub use types::*;

/// Upper bound on milestones per deal (Trustless Work V1 allows 50).
pub const MAX_MILESTONES: u32 = 50;
/// Ledgers to keep contract storage alive after each write (~120 days at 5 s).
pub const TTL_EXTEND_TO: u32 = 17_280 * 120;
pub const TTL_THRESHOLD: u32 = 17_280 * 30;
/// Shortest review window a deal may set: the client always gets time to object.
pub const MIN_REVIEW_SECS: u64 = 30;
