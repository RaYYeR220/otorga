# Claims

Every public claim about Otorga, with its status and the evidence for it.

| status | meaning |
|---|---|
| **REPRODUCIBLE** | anyone can re-run the evidence from this repository |
| **VERIFIED-LIVE** | it happened on-chain; `pnpm verify` re-checks it read-only |
| **MODELED** | an estimate or a "what would have happened", not something that ran |
| **NOT-CLAIMED** | explicitly not claimed (see the end) |

## The contracts

| claim | status | evidence |
|---|---|---|
| A Soroban custom account can hold the approver, service provider, release signer and platform roles of a Trustless Work V1 escrow and release it by rule, with no key, when the review window passed in silence | REPRODUCIBLE · VERIFIED-LIVE | `contracts/otorga-account/src/test/native.rs` (`keeper_releases_through_trustless_work_after_the_window`, both Trustless Work builds); testnet transactions <!-- n:testnet.tx.approve -->[`8437c8e8…`](https://stellar.expert/explorer/testnet/tx/8437c8e8b195afdb9713f5c221463ce282cb9f2c725c9e61ad884b661459d755)<!-- /n --> and <!-- n:testnet.tx.release -->[`7d704501…`](https://stellar.expert/explorer/testnet/tx/7d704501dd8af63637b19b7687a49424e8a45fa09da592a624f9e25bf2e8f465)<!-- /n --> |
| `Proof::Rule` authorizes only calls to the bound escrow, on the allow-listed functions, naming the account, while the clause holds | REPRODUCIBLE | `native.rs`: `other_escrow_functions_are_refused` (<!-- n:err.FnNotAllowed -->`FnNotAllowed` #114<!-- /n -->), `other_contracts_are_refused` (<!-- n:err.NotEscrow -->`NotEscrow` #113<!-- /n -->), `keeper_is_refused_before_the_window` (<!-- n:err.WindowOpen -->`WindowOpen` #105<!-- /n -->) |
| Too-early attempts are refused on-chain | VERIFIED-LIVE | <!-- n:testnet.tx.early -->[`9928864e…`](https://stellar.expert/explorer/testnet/tx/9928864eb15373bf3da392686fd8104c5958cc34d2214f9f0a284a01cd80cd52)<!-- /n --> (`failed account authentication … #105`) |
| A dispute stops the clock, even one ledger before the window ends | REPRODUCIBLE | `native.rs::a_dispute_one_ledger_earlier_wins`, `entrypoints.rs::a_dispute_stops_the_clock` (<!-- n:err.Disputed -->`Disputed` #106<!-- /n -->) |
| An undelivered milestone is refunded 100% to the client after its deadline, by anyone | REPRODUCIBLE · VERIFIED-LIVE | `entrypoints.rs::expire_refunds_after_a_missed_deadline`, `native.rs::keeper_opens_the_deadline_dispute_then_expire_refunds`; testnet <!-- n:testnet.tx.dispute -->[`7dcc7d09…`](https://stellar.expert/explorer/testnet/tx/7dcc7d09f0f1b903d30469c0dd2a94e9dd06d2a6aa9139f988d61d9ff6316f93)<!-- /n --> and <!-- n:testnet.tx.expire -->[`8830a398…`](https://stellar.expert/explorer/testnet/tx/8830a39805b14ff3ab2a06efec1744dafe0d415f0bb99e9de128261cfac0c734)<!-- /n --> |
| A local-value milestone pays the exact local amount at the live Reflector rate and returns the rest to the client in the same transaction | REPRODUCIBLE · VERIFIED-LIVE | `contracts/otorga-account/src/test/local.rs` (real Reflector v7.1 wasm); testnet <!-- n:testnet.tx.local -->[`f02deb7d…`](https://stellar.expert/explorer/testnet/tx/f02deb7d2250cc49312575b500657a9e425535e219170a6bad75ffe906041d5b)<!-- /n --> |
| A stale, missing or non-positive price stops the payout and leaves the escrow untouched | REPRODUCIBLE | `local.rs::a_stale_price_stops_the_release` (<!-- n:err.StalePrice -->`StalePrice` #120<!-- /n -->), `an_unknown_or_unpriced_currency_stops_the_release` (<!-- n:err.NoPrice -->`NoPrice` #119<!-- /n -->) |
| An account cannot be bound to an escrow whose roles do not name it and its referee, or whose terms differ | REPRODUCIBLE | `entrypoints.rs::constructor_refuses_an_escrow_it_does_not_hold` (<!-- n:err.NotBound -->`NotBound` #100<!-- /n -->), `constructor_refuses_terms_that_do_not_match_the_escrow` (<!-- n:err.TermsMismatch -->`TermsMismatch` #101<!-- /n -->); `otorga-factory` `attach_refuses_an_escrow_that_names_someone_else` |
| On the testnet build a keeper cannot redirect Trustless Work's fee | REPRODUCIBLE | `native.rs::keeper_cannot_pick_the_fee_address` (<!-- n:err.BadFeeAddress -->`BadFeeAddress` #117<!-- /n -->) |
| Both deployed Trustless Work V1 builds are supported (testnet `5618…`, mainnet `2ddb5ef1…`) | REPRODUCIBLE | the contract tests run on both real wasms (`contracts/fixtures`) |
| The escrows are deployed from Trustless Work's own installed wasm | VERIFIED-LIVE | `pnpm verify`: "factory deploys Trustless Work's wasm" |
| <!-- n:tests.total -->81<!-- /n --> test cases, with real auth in the decisive tests | REPRODUCIBLE | `cd contracts && stellar contract build && cargo test`; `pnpm -r test` |

## Build, deployment, keeper

| claim | status | evidence |
|---|---|---|
| The deployed contracts are the attested SEP-55 release build | VERIFIED-LIVE | `pnpm verify` compares on-chain wasm hashes with the release's `SHA256SUMS`; `gh attestation verify <wasm> -R RaYYeR220/otorga` |
| The testnet factory runs <!-- n:testnet.release -->[v0.1.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.1.0)<!-- /n --> | VERIFIED-LIVE | [PROOF.md](PROOF.md), `pnpm verify` |
| <!-- n:testnet.tx -->48<!-- /n --> recorded testnet transactions happened as recorded, including every USDC balance change | VERIFIED-LIVE | `pnpm verify` (Horizon `account_credited` effects, to the stroop) |
| The keeper releases a stalled deal and extends the TTL of the entries a payout needs | VERIFIED-LIVE | `deployments/testnet-runs.json` → `keeper`; [PROOF.md](PROOF.md) |
| Anyone can run the keeper | REPRODUCIBLE | `npx otorga-keeper --network testnet --once --dry-run` |

## The census

| claim | status | evidence |
|---|---|---|
| <!-- n:census.escrows -->1,441<!-- /n --> Trustless Work escrows were ever deployed on mainnet | REPRODUCIBLE | [census/README.md](census/README.md), `census/q2_escrows_history.sql`, `results/census.json` |
| <!-- n:census.count -->22<!-- /n --> non-test escrows were funded, never moved, and still hold <!-- n:census.usdc -->435.00<!-- /n --> USDC (median <!-- n:census.median -->161<!-- /n --> days without activity, snapshot ledger <!-- n:census.ledger -->66,049,966<!-- /n -->) | REPRODUCIBLE | same; `node census/build_census.mjs` rebuilds it from the exports |
| <!-- n:census.archived -->21<!-- /n --> of them have their balance entry archived | REPRODUCIBLE | `results/census.json` → `archived` per escrow |
| <!-- n:census.deliveredUnpaid -->4<!-- /n --> of them hold work that was delivered or approved but never paid; with an Otorga review window they would have been releasable by anyone | MODELED | the delivered/approved flags are on-chain facts; the "would have been releasable" part is a model of what a clause would have done, not a transaction |

## NOT-CLAIMED

- **No audit.** The contracts have not been audited.
- **No mainnet users.** <!-- n:mainnet.status -->not deployed yet: the scripts are ready (`scripts/deploy-mainnet.mjs`, `scripts/mainnet-runs.mjs`); mainnet rows appear here and in `pnpm verify` once they run<!-- /n -->. Nobody outside this project has used Otorga with real funds.
- **Cavos sign-in is not verified with a real account yet.** The Studio's Cavos login and its gasless relay are built, but have not been run end to end with a real Cavos user.
- **No Trustless Work V2 support.** V2 escrows (multi-approver, admin role) are not handled.
- **No claim that every stalled escrow was abandoned.** Some are donation pots that may still be open (<!-- n:census.kindfi -->7<!-- /n --> Kindfi pots); see the census limitations.
- **No claim about what any stalled escrow's parties intended.** The census reads state only.
