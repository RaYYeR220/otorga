# Criteria → evidence

| criterion | where to see it |
|---|---|
| **A working demo** | <!-- n:link.try -->[`/try`](https://otorga.vercel.app/try)<!-- /n -->: three live testnet scenarios, no wallet needed. Every press is a transaction on Stellar Expert. Step-by-step: [JUDGES.md](../JUDGES.md) |
| **A clear README: what it does** | [README → top and "The clauses"](../README.md) |
| **A clear README: how to run it** | [README → "Run locally"](../README.md#run-locally) and `pnpm verify` |
| **A clear README: which Stellar tools** | [README → "How it uses Stellar"](../README.md#how-it-uses-stellar) |
| **A real problem for real users** | Freelancers get paid when a client goes silent; clients get refunded when nothing is delivered. On mainnet, <!-- n:census.count -->22<!-- /n --> Trustless Work escrows hold <!-- n:census.usdc -->435.00<!-- /n --> USDC unmoved for a median of <!-- n:census.median -->161<!-- /n --> days, with <!-- n:census.openDisputes -->0<!-- /n --> open disputes. Source: [census/README.md](../census/README.md) |
| **Works on Stellar** | Mainnet: factory <!-- n:mainnet.factory -->[`CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ`](https://stellar.expert/explorer/public/contract/CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ)<!-- /n -->, one deal ran all three clauses with real USDC ([PROOF.md](../PROOF.md#mainnet)). Testnet: factory <!-- n:testnet.factory -->[`CCQQG4OFD53AVPIEKRNCTK232NGABYPSN44DBIPFCW6XTFX4TTHL5YTR`](https://stellar.expert/explorer/testnet/contract/CCQQG4OFD53AVPIEKRNCTK232NGABYPSN44DBIPFCW6XTFX4TTHL5YTR)<!-- /n -->, built from the attested release <!-- n:testnet.release -->[v0.2.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.2.0)<!-- /n -->. <!-- n:testnet.tx -->88<!-- /n --> recorded transactions, all re-checkable with `pnpm verify`. Mainnet status: <!-- n:mainnet.status -->deployed: factory [`CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ`](https://stellar.expert/explorer/public/contract/CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ), [v0.2.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.2.0)<!-- /n -->. |
| **Code quality and tests** | <!-- n:tests.total -->101<!-- /n --> test cases, with contract tests on the real Trustless Work and Reflector wasms. CI on every push. [SECURITY.md](../SECURITY.md) maps each defence to its tests |
| **Honesty about limits** | [README → "Honest limits"](../README.md#honest-limits), [CLAIMS.md](../CLAIMS.md) (with NOT-CLAIMED) |

## Ecosystem tools

| tool | used for | status |
|---|---|---|
| **Trustless Work** | The escrows themselves. Every deal is a Trustless Work V1 multi-release escrow deployed from Trustless Work's own wasm. Otorga's account holds the approver, service provider, release signer and platform roles, and its referee is the dispute resolver. Releases and refunds are Trustless Work's own `approve_milestone`, `release_milestone_funds`, `dispute_milestone` and `resolve_milestone_dispute`. | live on testnet |
| **Reflector** | The FX feed for local-value milestones: v7.1 `lastprice`, failing closed on stale prices. | live on testnet (BRL, MXN, ARS, XAU); mainnet quotes (CLP) are read by `scripts/mainnet-runs.mjs` |
| **Cavos** | Studio wallets: Google or email sign-in, a classic G-account, gasless on testnet through a fee-bump relay. The SDK's `cavosSigner` wraps Cavos Kit's `signXdr`. | **verified with a real Google sign-in** on testnet: sponsored account + USDC trustline [`e6c3e900…`](https://stellar.expert/explorer/testnet/tx/e6c3e900f149c18c1469560576edc8be570ca2c7805a7b7cdbef0aaae5d09d4e), [`ba51a07e…`](https://stellar.expert/explorer/testnet/tx/ba51a07ef2d44be918914ced378757670e255953bf9cbd56359fc157179bdfc5) |
