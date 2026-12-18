# Security

Otorga is **not audited**. It has had one independent review (Dec 18, below), and every finding is fixed or documented. This page lists what the contracts defend against and which tests pin each defence. All the tests run on the real Trustless Work and Reflector wasms (`contracts/fixtures`). The authorization tests build real authorization entries; none of them mocks the account's auth.

## Threat model

- **A keeper (anyone) tries to make the account authorize something else.** `Proof::Rule` carries no key, so anyone can present it. `__check_auth` (`contracts/otorga-account/src/auth.rs`) accepts it only when all of these hold:
  - the entry authorizes exactly one call (<!-- n:err.BadContext -->`BadContext` #112<!-- /n -->), so an entry cannot smuggle in sub-invocations that never run;
  - that call targets the bound escrow;
  - the function is `approve_milestone`, `release_milestone_funds`, `dispute_milestone` or `extend_contract_ttl`;
  - the role argument is the account itself;
  - the clause holds.

  The check writes nothing.

  Tests in `contracts/otorga-account/src/test/native.rs`:
  - `other_contracts_are_refused`: <!-- n:err.NotEscrow -->`NotEscrow` #113<!-- /n -->
  - `other_escrow_functions_are_refused`: <!-- n:err.FnNotAllowed -->`FnNotAllowed` #114<!-- /n -->
  - `keeper_is_refused_before_the_window`: <!-- n:err.WindowOpen -->`WindowOpen` #105<!-- /n -->, <!-- n:err.NotSubmitted -->`NotSubmitted` #103<!-- /n -->
  - `delivered_milestones_cannot_be_disputed_natively`: <!-- n:err.AlreadySubmitted -->`AlreadySubmitted` #104<!-- /n -->
  - `local_value_never_releases_natively`: <!-- n:err.LocalViaFire -->`LocalViaFire` #118<!-- /n -->
  - `a_human_signature_is_not_needed_and_not_enough`

  Tests in `review.rs`: `f1_an_unexercised_sub_invocation_is_refused_and_changes_nothing`, `f1_an_approve_with_a_phantom_release_is_refused`.
- **The keeper redirects Trustless Work's fee.** On the testnet build `release_milestone_funds` takes the fee address as an argument. The account only authorizes the official address. Test: `native.rs::keeper_cannot_pick_the_fee_address` (<!-- n:err.BadFeeAddress -->`BadFeeAddress` #117<!-- /n -->).
- **Racing a dispute.** A dispute opened one ledger before the window ends wins, on both the direct path and `fire`. If a dispute lands between approve and release, Trustless Work itself refuses the release (`#32`).
  - Tests: `native.rs::a_dispute_one_ledger_earlier_wins`, `native.rs::a_dispute_between_approve_and_release_wins`, `entrypoints.rs::a_dispute_stops_the_clock` (<!-- n:err.Disputed -->`Disputed` #106<!-- /n -->).
- **Reading stale escrow state inside authorization.** `__check_auth` never reads Trustless Work. Trustless Work is the caller at that moment, and Soroban forbids re-entering a contract already on the call stack ("Contract re-entry is not allowed").
  - On the direct path, each clause is checked on the account's own records. Only the account's entrypoints write those records, in the same transaction as the Trustless Work action they record.
  - The entrypoints (`submit`, `approve`, `dispute`, `fire`, `expire`) decide whether a milestone is closed from Trustless Work's own flags.
  - `state()` merges both views.
  - Tests: `review.rs::f1_a_native_release_leaves_the_account_consistent`, `f1_a_failed_call_leaves_no_trace`.
- **Binding an account to an escrow it does not control.** The constructor reads the escrow and refuses unless:
  - the escrow runs Trustless Work's own wasm for the lineage (<!-- n:err.NotTrustlessWork -->`NotTrustlessWork` #123<!-- /n -->);
  - its approver, service provider, release signer and platform are this account;
  - its dispute resolver is this account's referee;
  - its token, amounts, receivers and platform fee (0) match the terms;
  - no milestone has moved yet.

  The factory's addresses commit to the creator, the exact terms and a salt. Nobody can front-run an `attach`, and the creator cannot change the clauses after the escrow was funded.

  Tests:
  - `entrypoints.rs::constructor_refuses_an_escrow_it_does_not_hold`: <!-- n:err.NotBound -->`NotBound` #100<!-- /n -->
  - `entrypoints.rs::constructor_refuses_terms_that_do_not_match_the_escrow`: <!-- n:err.TermsMismatch -->`TermsMismatch` #101<!-- /n -->
  - `review.rs::f3_a_lookalike_escrow_does_not_bind`, `f3_an_escrow_of_the_other_build_does_not_bind`
  - `otorga-factory`: `the_predicted_addresses_commit_to_the_terms`, `attach_needs_trustless_works_wasm` (<!-- n:facErr.NotTrustlessWork -->`NotTrustlessWork` #300<!-- /n -->), `attach_refuses_an_escrow_that_names_someone_else`
- **Terms nobody should sign.** The constructor refuses all of these (<!-- n:err.BadTerms -->`BadTerms` #122<!-- /n -->):
  - a review window under <!-- n:const.minReview -->30<!-- /n --> s;
  - a deadline already in the past;
  - an arbiter who is a party;
  - a client who is also the provider.

  Tests: `review.rs::f8_*`, `f2_self_serving_terms_do_not_bind`.
- **Paying at a bad rate.** A local-value payout reads Reflector first. A missing price, a non-positive price or one older than <!-- n:const.maxPriceAge -->900<!-- /n --> s reverts before the escrow is touched. If the buffer is short, the provider gets everything received and the client gets 0, with no panic. Tests in `contracts/otorga-account/src/test/local.rs`:
  - `a_stale_price_stops_the_release`: <!-- n:err.StalePrice -->`StalePrice` #120<!-- /n -->
  - `an_unknown_or_unpriced_currency_stops_the_release`: <!-- n:err.NoPrice -->`NoPrice` #119<!-- /n -->
  - `a_short_buffer_pays_everything_to_the_provider`
  - `just_inside_the_age_limit_is_fine`
- **A missed deadline versus a dispute.** When nothing was submitted by the deadline, the refund wins:
  - after the deadline, a party dispute on that milestone is refused (<!-- n:err.DeadlinePassed -->`DeadlinePassed` #107<!-- /n -->);
  - the arbiter cannot rule on it (<!-- n:refErr.DeadlineRefund -->`DeadlineRefund` #204<!-- /n -->);
  - `expire` refunds the client.

  Before the deadline, a disputed milestone is the arbiter's to rule on. Tests: `review.rs::f7_*`.
- **Acting for someone else.** Each party action requires its own signature:
  - `submit` needs the provider;
  - `approve` needs the client;
  - `dispute` needs the client or the provider;
  - the referee's `rule` needs the arbiter;
  - the referee's `refund` needs the account, as the direct caller.

  Tests:
  - `entrypoints.rs`: `only_the_provider_submits`, `only_the_client_approves`, `either_party_may_dispute_but_nobody_else` (<!-- n:err.NotParty -->`NotParty` #111<!-- /n -->)
  - `otorga-referee` `rulings.rs`: `only_the_arbiter_rules`, `strangers_cannot_ask_for_a_refund`, `no_ruling_without_a_party_dispute` (<!-- n:refErr.NotDisputed -->`NotDisputed` #201<!-- /n -->)
  - `review.rs::a_rule_entry_cannot_drive_the_referee`
- **Custody.** The account holds no funds between transactions, with one exception. A local-value release pays the provider first. If the client's transfer fails (for example a removed trustline), the provider is still paid and the client's share stays in the account until anyone calls `claim()`, which pays it to the client. Leftovers in the escrow (over-funding, stray transfers) go back to the client through the referee's permissionless `sweep()` once every milestone is closed. Tests: `review.rs::f6_the_provider_is_paid_even_if_the_client_cannot_receive`, `f4_sweep_returns_overfunding_to_the_client`.
- **Replaying an authorization.** The host records each authorization entry's nonce per address until the entry expires, and a reused nonce fails with `Error(Auth, ExistingValue)` (test `native.rs::a_nonce_is_good_once`). This is not the protection, though: `Proof::Rule` binds no key, so anyone can mint a fresh entry. The clause check above is what decides.

## Independent review (Dec 18)

An independent review of the contracts reported one critical, three medium and four low findings, plus informational notes. All are fixed in [v0.2.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.2.0), except F-5, which is documented. Each fix has a regression test in `contracts/otorga-account/src/test/review.rs` unless noted.

| id | severity | what it was | the fix | regression test |
|---|---|---|---|---|
| F-1 | critical | An authorization entry whose root was an allowed call could carry a sub-invocation that never ran. `__check_auth` validated and recorded it, so the account could believe a due milestone was released while Trustless Work still held it. That froze the milestone for good, and anyone could do it. | `__check_auth` accepts exactly one authorized call (<!-- n:err.BadContext -->`BadContext` #112<!-- /n -->) and writes nothing. The entrypoints decide "closed" from Trustless Work's flags, and `state()` merges them. | `f1_an_unexercised_sub_invocation_is_refused_and_changes_nothing`, `f1_an_approve_with_a_phantom_release_is_refused`, `f1_a_native_release_leaves_the_account_consistent`, `f1_a_failed_call_leaves_no_trace` |
| F-2 | medium | The addresses for an escrow created elsewhere committed only to the creator and a salt, so the creator could pick the clauses after the escrow was funded. | The predicted addresses commit to sha256 of the terms: `predict(creator, terms, salt)`. | `otorga-factory::the_predicted_addresses_commit_to_the_terms`, `f2_self_serving_terms_do_not_bind` |
| F-3 | medium | An account could bind to any contract exposing `get_escrow`, including a real escrow of the other Trustless Work build, which would never pay. | The constructor requires the escrow's code to be exactly Trustless Work's wasm for the lineage (<!-- n:err.NotTrustlessWork -->`NotTrustlessWork` #123<!-- /n -->). `attach` requires the factory's configured wasm (<!-- n:facErr.NotTrustlessWork -->`NotTrustlessWork` #300<!-- /n -->). | `f3_a_lookalike_escrow_does_not_bind`, `f3_an_escrow_of_the_other_build_does_not_bind`, `otorga-factory::attach_needs_trustless_works_wasm` |
| F-4 | medium | Over-funding or tokens sent to the escrow were stranded: nothing called Trustless Work's `withdraw_remaining_funds`. | Permissionless `referee.sweep()` once every milestone is closed (otherwise <!-- n:refErr.NotFinished -->`NotFinished` #205<!-- /n -->). The SDK refuses to over-fund, and the keeper sweeps closed deals. | `f4_sweep_returns_overfunding_to_the_client` |
| F-5 | low | On the mainnet build Trustless Work pays its fee account in the escrow's token. With a token that account does not trust, every payout fails. | Documented limit: Otorga deals use USDC, which that account trusts. | `f5_the_mainnet_fee_account_must_trust_the_token` (documents the behaviour) |
| F-6 | low | In a local-value release, a failing transfer to the client reverted the provider's payout too. | The provider is paid first. The client's share is held and paid by `claim()` (<!-- n:err.NothingToClaim -->`NothingToClaim` #124<!-- /n --> when there is none). | `f6_the_provider_is_paid_even_if_the_client_cannot_receive` |
| F-7 | low | A missed deadline and a party dispute overlapped. The arbiter could rule on a milestone that was never delivered, and the outcome depended on who acted first. | The deadline wins when nothing was submitted: a dispute after the deadline is refused (<!-- n:err.DeadlinePassed -->`DeadlinePassed` #107<!-- /n -->) and the arbiter cannot rule (<!-- n:refErr.DeadlineRefund -->`DeadlineRefund` #204<!-- /n -->). | `f7_no_party_dispute_after_a_missed_deadline`, `f7_the_arbiter_cannot_rule_once_an_undelivered_milestone_is_overdue`, `f7_before_the_deadline_the_arbiter_still_rules` |
| F-8 | low | Terms were barely validated: a zero review window, a past deadline, an arbiter who is a party. | The constructor enforces a review window of at least <!-- n:const.minReview -->30<!-- /n --> s, a future deadline (or none), an arbiter outside the deal, and client ≠ provider (<!-- n:err.BadTerms -->`BadTerms` #122<!-- /n -->). | `f8_a_review_window_below_the_minimum_is_refused`, `f8_a_deadline_in_the_past_is_refused`, `f8_the_arbiter_cannot_be_a_party` |
| info | — | The arbiter has no fallback if it disappears. The provider chooses when to fire a local-value milestone within the fresh-price limit. The local value assumes a USD stablecoin. Junk deals cost the keeper time. A record field was written but never read. The nonce wording above was overstated. | All listed under known limits below. The keeper skips unfunded deals and sweeps closed ones. The unused field was removed and the nonce wording corrected. | — |

## Known limits

- **The arbiter is trusted for disputed milestones.** It is one named address, and there is no fallback if it stops answering.
- **Local value assumes a USD stablecoin.** It pays the token 1:1 with USD, and Otorga deals use USDC. Within the fresh-price limit, the provider chooses when to fire.
- **On the mainnet build the escrow's token must be one Trustless Work's fee account trusts** (USDC does).
- **The keeper is a GitHub Actions job.** Liveness depends on someone running a keeper, but every clause is permissionless.
- **Soroban state expires.** The keeper extends the entries of pending deals. A deal nobody watches can have its escrow data archived, and it must then be restored before it can pay out.

## Reporting

Please open a [GitHub security advisory](https://github.com/RaYYeR220/otorga/security/advisories/new) rather than a public issue.
