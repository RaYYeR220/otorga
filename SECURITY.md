# Security

Otorga is **not audited**. This page lists what the contracts defend against and which tests pin each defence. All the tests run on the real Trustless Work and Reflector wasms (`contracts/fixtures`). The authorization tests build real authorization entries; none of them mocks the account's auth.

## Threat model

- **A keeper (anyone) tries to make the account authorize something else.** `Proof::Rule` carries no key, so its scope is everything. `__check_auth` (`contracts/otorga-account/src/auth.rs`) accepts it only when all of these hold:
  - every authorized call targets the bound escrow;
  - the function is `approve_milestone`, `release_milestone_funds`, `dispute_milestone` or `extend_contract_ttl`;
  - the role argument is the account itself;
  - the clause holds on the account's own records.

  Tests in `contracts/otorga-account/src/test/native.rs`:
  - `other_contracts_are_refused`: <!-- n:err.NotEscrow -->`NotEscrow` #113<!-- /n -->
  - `other_escrow_functions_are_refused`: <!-- n:err.FnNotAllowed -->`FnNotAllowed` #114<!-- /n -->
  - `keeper_is_refused_before_the_window`: <!-- n:err.WindowOpen -->`WindowOpen` #105<!-- /n -->, <!-- n:err.NotSubmitted -->`NotSubmitted` #103<!-- /n -->
  - `delivered_milestones_cannot_be_disputed_natively`: <!-- n:err.AlreadySubmitted -->`AlreadySubmitted` #104<!-- /n -->
  - `local_value_never_releases_natively`: <!-- n:err.LocalViaFire -->`LocalViaFire` #118<!-- /n -->
  - `a_human_signature_is_not_needed_and_not_enough`
- **The keeper redirects Trustless Work's fee.** On the testnet build `release_milestone_funds` takes the fee address as an argument. The account only authorizes the official address. Test: `native.rs::keeper_cannot_pick_the_fee_address` (<!-- n:err.BadFeeAddress -->`BadFeeAddress` #117<!-- /n -->).
- **Racing a dispute.** A dispute opened one ledger before the window ends wins, on both the direct path and `fire`. If a dispute lands between approve and release, Trustless Work itself refuses the release (`#32`).
  - Tests: `native.rs::a_dispute_one_ledger_earlier_wins`, `native.rs::a_dispute_between_approve_and_release_wins`, `entrypoints.rs::a_dispute_stops_the_clock` (<!-- n:err.Disputed -->`Disputed` #106<!-- /n -->).
- **Reading stale escrow state inside authorization.** `__check_auth` never reads Trustless Work. Trustless Work is the caller at that moment, and Soroban forbids re-entering a contract already on the call stack ("Contract re-entry is not allowed"). So every clause is checked on the account's own records, which change only through the account's entrypoints and its own authorizations. The entrypoints `fire`, `expire` and `approve` also read the escrow's flags before acting.
- **Binding an account to someone else's escrow.** The constructor reads the escrow and refuses unless:
  - its approver, service provider, release signer and platform are this account;
  - its dispute resolver is this account's referee;
  - its token, amounts, receivers and platform fee (0) match the terms;
  - no milestone has moved yet.

  Factory salts include the creator, so nobody can front-run an `attach` with other terms. Tests:
  - `entrypoints.rs::constructor_refuses_an_escrow_it_does_not_hold`: <!-- n:err.NotBound -->`NotBound` #100<!-- /n -->
  - `entrypoints.rs::constructor_refuses_terms_that_do_not_match_the_escrow`: <!-- n:err.TermsMismatch -->`TermsMismatch` #101<!-- /n -->
  - `otorga-factory` `attach_refuses_an_escrow_that_names_someone_else`, `a_salt_is_used_once_per_creator`
- **Paying at a bad rate.** A local-value payout reads Reflector first. A missing price, a non-positive price or one older than <!-- n:const.maxPriceAge -->900<!-- /n --> s reverts before the escrow is touched. If the buffer is short, the provider gets everything received and the client gets 0, with no panic. Tests in `contracts/otorga-account/src/test/local.rs`:
  - `a_stale_price_stops_the_release`: <!-- n:err.StalePrice -->`StalePrice` #120<!-- /n -->
  - `an_unknown_or_unpriced_currency_stops_the_release`: <!-- n:err.NoPrice -->`NoPrice` #119<!-- /n -->
  - `a_short_buffer_pays_everything_to_the_provider`
  - `just_inside_the_age_limit_is_fine`
- **Replaying an authorization.** Every authorization entry carries a nonce that the host records per address until the entry expires. A reused nonce fails with `Error(Auth, ExistingValue)`. Test: `native.rs::a_nonce_is_good_once`.
- **Acting for someone else.** Each party action requires its own signature:
  - `submit` needs the provider;
  - `approve` needs the client;
  - `dispute` needs the client or the provider;
  - the referee's `rule` needs the arbiter;
  - the referee's `refund` needs the account, as the direct caller.

  The arbiter cannot rule on a deadline dispute. Tests:
  - `entrypoints.rs`: `only_the_provider_submits`, `only_the_client_approves`, `either_party_may_dispute_but_nobody_else` (<!-- n:err.NotParty -->`NotParty` #111<!-- /n -->)
  - `otorga-referee` `rulings.rs`: `only_the_arbiter_rules`, `strangers_cannot_ask_for_a_refund`, `no_ruling_without_a_party_dispute` (<!-- n:refErr.NotDisputed -->`NotDisputed` #201<!-- /n -->)
- **Custody.** The account never holds funds between transactions. A local-value release pays both sides in the same call; `local.rs` asserts the account's balance is 0 afterwards.

## Known limits

- The arbiter is trusted for disputed milestones: it is one named address.
- The repository's keeper is a GitHub Actions job. Liveness depends on someone running a keeper, but every clause is permissionless.
- Soroban state expires. The keeper extends the entries of pending deals; a deal nobody watches can have its escrow data archived, and then it must be restored before it can pay out.

## Reporting

Please open a [GitHub security advisory](https://github.com/RaYYeR220/otorga/security/advisories/new) rather than a public issue.
