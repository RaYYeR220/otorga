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
| A Soroban custom account can hold the approver, service provider, release signer and platform roles of a Trustless Work V1 escrow and release it by rule, with no key, when the review window passed in silence | REPRODUCIBLE · VERIFIED-LIVE | `contracts/otorga-account/src/test/native.rs` (`keeper_releases_through_trustless_work_after_the_window`, both Trustless Work builds); testnet transactions <!-- n:testnet.tx.approve -->[`49b26362…`](https://stellar.expert/explorer/testnet/tx/49b26362790028ada9a80ff1e1a3ef9fa2d33d35bcd9b4c655154b072cdcf2f6)<!-- /n --> and <!-- n:testnet.tx.release -->[`7bd8c20a…`](https://stellar.expert/explorer/testnet/tx/7bd8c20abc0b3f974e875b29db2da9004bc350844a792c319235dd6735bfc9ea)<!-- /n --> |
| An authorization entry carrying `Proof::Rule` can authorize exactly one call, and checking it changes no state | REPRODUCIBLE | `review.rs`: `f1_an_unexercised_sub_invocation_is_refused_and_changes_nothing` (<!-- n:err.BadContext -->`BadContext` #112<!-- /n -->), `f1_a_native_release_leaves_the_account_consistent` |
| `Proof::Rule` authorizes only calls to the bound escrow, on the allow-listed functions, naming the account, while the clause holds | REPRODUCIBLE | `native.rs`: `other_escrow_functions_are_refused` (<!-- n:err.FnNotAllowed -->`FnNotAllowed` #114<!-- /n -->), `other_contracts_are_refused` (<!-- n:err.NotEscrow -->`NotEscrow` #113<!-- /n -->), `keeper_is_refused_before_the_window` (<!-- n:err.WindowOpen -->`WindowOpen` #105<!-- /n -->) |
| Too-early attempts are refused on-chain | VERIFIED-LIVE | <!-- n:testnet.tx.early -->[`a1aea4f2…`](https://stellar.expert/explorer/testnet/tx/a1aea4f2147a7d430d46d7767b49fc8aad85bf0a408ba8624e58fa2bcf3f17cf)<!-- /n --> (`failed account authentication … #105`) |
| A dispute stops the clock, even one ledger before the window ends | REPRODUCIBLE | `native.rs::a_dispute_one_ledger_earlier_wins`, `entrypoints.rs::a_dispute_stops_the_clock` (<!-- n:err.Disputed -->`Disputed` #106<!-- /n -->) |
| An undelivered milestone is refunded 100% to the client after its deadline, by anyone | REPRODUCIBLE · VERIFIED-LIVE | `entrypoints.rs::expire_refunds_after_a_missed_deadline`, `native.rs::keeper_opens_the_deadline_dispute_then_expire_refunds`; testnet <!-- n:testnet.tx.dispute -->[`bdfeca35…`](https://stellar.expert/explorer/testnet/tx/bdfeca359cb287f12c7f866842315a9e47a5b1c0340608a78dad35002dc723de)<!-- /n --> and <!-- n:testnet.tx.expire -->[`c476a0a4…`](https://stellar.expert/explorer/testnet/tx/c476a0a401e1d9adcc3630780a90d87ab35a0fcca9a9fa1044eec200616b9b51)<!-- /n --> |
| A local-value milestone pays the exact local amount at the live Reflector rate and returns the rest to the client in the same transaction | REPRODUCIBLE · VERIFIED-LIVE | `contracts/otorga-account/src/test/local.rs` (real Reflector v7.1 wasm); testnet <!-- n:testnet.tx.local -->[`cb8d04b0…`](https://stellar.expert/explorer/testnet/tx/cb8d04b066cb044b5897ad4574a28a282b2f2128e35fa194a1e0469fa9a0d7ec)<!-- /n --> |
| A stale, missing or non-positive price stops the payout and leaves the escrow untouched | REPRODUCIBLE | `local.rs::a_stale_price_stops_the_release` (<!-- n:err.StalePrice -->`StalePrice` #120<!-- /n -->), `an_unknown_or_unpriced_currency_stops_the_release` (<!-- n:err.NoPrice -->`NoPrice` #119<!-- /n -->) |
| An account binds only to Trustless Work's own wasm for its lineage | REPRODUCIBLE | `review.rs::f3_a_lookalike_escrow_does_not_bind`, `f3_an_escrow_of_the_other_build_does_not_bind` (<!-- n:err.NotTrustlessWork -->`NotTrustlessWork` #123<!-- /n -->) |
| The addresses an escrow names commit to the exact terms; the clauses cannot be chosen after funding | REPRODUCIBLE | `otorga-factory::the_predicted_addresses_commit_to_the_terms` |
| After a missed deadline with nothing delivered, the refund wins: no party dispute, no ruling | REPRODUCIBLE | `review.rs::f7_*` (<!-- n:err.DeadlinePassed -->`DeadlinePassed` #107<!-- /n -->, <!-- n:refErr.DeadlineRefund -->`DeadlineRefund` #204<!-- /n -->) |
| What is left in an escrow after every milestone closes goes back to the client, by anyone's call | REPRODUCIBLE | `review.rs::f4_sweep_returns_overfunding_to_the_client` |
| An account cannot be bound to an escrow whose roles do not name it and its referee, or whose terms differ | REPRODUCIBLE | `entrypoints.rs::constructor_refuses_an_escrow_it_does_not_hold` (<!-- n:err.NotBound -->`NotBound` #100<!-- /n -->), `constructor_refuses_terms_that_do_not_match_the_escrow` (<!-- n:err.TermsMismatch -->`TermsMismatch` #101<!-- /n -->); `otorga-factory` `attach_refuses_an_escrow_that_names_someone_else` |
| On the testnet build a keeper cannot redirect Trustless Work's fee | REPRODUCIBLE | `native.rs::keeper_cannot_pick_the_fee_address` (<!-- n:err.BadFeeAddress -->`BadFeeAddress` #117<!-- /n -->) |
| Both deployed Trustless Work V1 builds are supported (testnet `5618…`, mainnet `2ddb5ef1…`) | REPRODUCIBLE | the contract tests run on both real wasms (`contracts/fixtures`) |
| The escrows are deployed from Trustless Work's own installed wasm | VERIFIED-LIVE | `pnpm verify`: "factory deploys Trustless Work's wasm" |
| <!-- n:tests.total -->101<!-- /n --> test cases, with real auth in the decisive tests | REPRODUCIBLE | `cd contracts && stellar contract build && cargo test`; `pnpm -r test` |

## Mainnet

| claim | status | evidence |
|---|---|---|
| Otorga is deployed on Stellar mainnet from the attested release | VERIFIED-LIVE | factory <!-- n:mainnet.factory -->[`CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ`](https://stellar.expert/explorer/public/contract/CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ)<!-- /n -->, <!-- n:mainnet.release -->[v0.2.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.2.0)<!-- /n -->; `pnpm verify` compares the on-chain wasm hashes with the release's `SHA256SUMS` |
| On mainnet, with real USDC, one deal ran all three clauses: a release after silence through Trustless Work directly, a deadline refund, and a CLP local-value payment at the Reflector rate; an early attempt was refused on-chain | VERIFIED-LIVE | [PROOF.md](PROOF.md#mainnet); <!-- n:mainnet.tx.release -->[`83e28f79…`](https://stellar.expert/explorer/public/tx/83e28f797f7dc5b09cb33354c5c1dd5029d8227008e631cb0eb6790a12ada25c)<!-- /n -->, <!-- n:mainnet.tx.expire -->[`7a30f820…`](https://stellar.expert/explorer/public/tx/7a30f820e6cf7dbe9167a50a6414ef88df09ea4b480530b052d748dae9e87dd1)<!-- /n -->, <!-- n:mainnet.tx.local -->[`2c04ee90…`](https://stellar.expert/explorer/public/tx/2c04ee90fa9d3c04bac111b5a69328cd9e779492a4a321a76ee4add7c604ed14)<!-- /n -->, <!-- n:mainnet.tx.early -->[`b8e07734…`](https://stellar.expert/explorer/public/tx/b8e07734dcb764fa5db59e50d21ecdfec284115db677ba30d2a8d8ed917b6589)<!-- /n -->; `pnpm verify` |

## Build, deployment, keeper

| claim | status | evidence |
|---|---|---|
| The deployed contracts are the attested SEP-55 release build | VERIFIED-LIVE | `pnpm verify` compares on-chain wasm hashes with the release's `SHA256SUMS`; `gh attestation verify <wasm> -R RaYYeR220/otorga` |
| The testnet factory runs <!-- n:testnet.release -->[v0.2.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.2.0)<!-- /n --> | VERIFIED-LIVE | [PROOF.md](PROOF.md), `pnpm verify` |
| <!-- n:testnet.tx -->88<!-- /n --> recorded testnet transactions happened as recorded, including every USDC balance change | VERIFIED-LIVE | `pnpm verify` (Horizon `account_credited` effects, to the stroop) |
| The keeper releases a stalled deal and extends the TTL of the entries a payout needs | VERIFIED-LIVE | `deployments/testnet-runs.json` → `keeper`; [PROOF.md](PROOF.md) |
| Anyone can run the keeper | REPRODUCIBLE | `npx otorga-keeper --network testnet --once --dry-run` |

## Wallets

| claim | status | evidence |
|---|---|---|
| A real Google sign-in through Cavos creates a gasless Stellar testnet wallet for the Studio: Cavos sponsors the account and its USDC trustline, so the user holds no XLM | VERIFIED-LIVE | [`e6c3e900…`](https://stellar.expert/explorer/testnet/tx/e6c3e900f149c18c1469560576edc8be570ca2c7805a7b7cdbef0aaae5d09d4e) (account), [`ba51a07e…`](https://stellar.expert/explorer/testnet/tx/ba51a07ef2d44be918914ced378757670e255953bf9cbd56359fc157179bdfc5) (USDC trustline), [`8c6af6b1…`](https://stellar.expert/explorer/testnet/tx/8c6af6b1abc2ab3aa5bf00e64cfc0c263ac6866b9d23991ee7a6ba8b540c0c8f) (Studio faucet, 5 USDC) |
| A 0-XLM wallet signs Otorga deal calls while the site's relay pays the fee | VERIFIED-LIVE | testnet runs with keys set up like Cavos accounts (see `apps/web/README.md`) |

## Upstream

| claim | status | evidence |
|---|---|---|
| The deadline pattern and the custom-account pitfall were shared with Trustless Work | VERIFIED-LIVE | [comment on #132](https://github.com/Trustless-Work/trustlesswork-smart-contract-stellar/issues/132#issuecomment-7866549198) |
| The census finding on archived balances was reported to Trustless Work | VERIFIED-LIVE | [issue #143](https://github.com/Trustless-Work/trustlesswork-smart-contract-stellar/issues/143) |

## The census

| claim | status | evidence |
|---|---|---|
| <!-- n:census.escrows -->1,441<!-- /n --> Trustless Work escrows were ever deployed on mainnet | REPRODUCIBLE | [census/README.md](census/README.md), `census/q2_escrows_history.sql`, `results/census.json` |
| <!-- n:census.count -->22<!-- /n --> non-test escrows were funded, never moved, and still hold <!-- n:census.usdc -->435.00<!-- /n --> USDC (median <!-- n:census.median -->161<!-- /n --> days without activity, snapshot ledger <!-- n:census.ledger -->66,049,966<!-- /n -->) | REPRODUCIBLE | same; `node census/build_census.mjs` rebuilds it from the exports |
| <!-- n:census.archived -->21<!-- /n --> of them have their balance entry archived | REPRODUCIBLE | `results/census.json` → `archived` per escrow |
| <!-- n:census.deliveredUnpaid -->4<!-- /n --> of them hold work that was delivered or approved but never paid; with an Otorga review window they would have been releasable by anyone | MODELED | the delivered/approved flags are on-chain facts; the "would have been releasable" part is a model of what a clause would have done, not a transaction |

## NOT-CLAIMED

- **No audit.** The contracts have had one independent review (Dec 18), and its findings are fixed or documented in [SECURITY.md](SECURITY.md#independent-review-dec-18). That review is not an audit.
- **No mainnet users.** Mainnet is <!-- n:mainnet.status -->deployed: factory [`CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ`](https://stellar.expert/explorer/public/contract/CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ), [v0.2.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.2.0)<!-- /n -->. The one mainnet deal is between the project's own keys. Nobody outside this project has used Otorga with real funds.
- **No scheduled keeper on mainnet** and no "run it on mainnet" button on the site. Anyone can run the keeper against mainnet with their own key.
- **No stellar.expert "verified" badge claimed** unless it shows: <!-- n:sep55 -->not shown as verified yet: the v0.2.0 wasms carry `source_repo` and GitHub build attestations, and stellar.expert accepted the release's validation requests, but on 2026-12-19 its mainnet contract pages did not yet show the contracts as verified. ([factory on stellar.expert](https://stellar.expert/explorer/public/contract/CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ))<!-- /n -->
- **A deal signed by a real Cavos wallet is not claimed yet.** A real Cavos sign-in, its sponsored account and the faucet ran on testnet (see Wallets); creating and funding a deal from a Cavos wallet has only run with keys set up the same way.
- **No Trustless Work V2 support.** V2 escrows (multi-approver, admin role) are not handled.
- **No claim that every stalled escrow was abandoned.** Some are donation pots that may still be open (<!-- n:census.kindfi -->7<!-- /n --> Kindfi pots); see the census limitations.
- **No claim about what any stalled escrow's parties intended.** The census reads state only.
