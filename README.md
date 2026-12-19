# Otorga

**Get paid even when your client goes quiet.**

> *Quien calla, otorga.* · *Sükût ikrardan gelir.* · Silence is consent.

Otorga puts clauses on [Trustless Work](https://www.trustlesswork.com) escrows on Stellar. A Soroban account holds the escrow's roles and lets it act on its own when a clause allows:

- **Review window.** The provider delivers a milestone. If the client neither approves nor objects in time, anyone can release it.
- **Deadline.** If a milestone is not delivered by its date, anyone can refund it to the client.
- **Local value.** A milestone priced in pesos, reais or gold is paid at the live [Reflector](https://reflector.network) rate. The rest of the escrow goes back to the client in the same transaction.

The escrow stays a normal Trustless Work V1 escrow, deployed from Trustless Work's own wasm. Otorga is the address in its roles.

## Why

Escrow protects both sides from a dispute. It does nothing when nobody acts.

On Stellar mainnet, **<!-- n:census.count -->22<!-- /n --> Trustless Work escrows hold <!-- n:census.usdc -->435.00<!-- /n --> USDC and have not moved for a median of <!-- n:census.median -->161<!-- /n --> days** (shortest <!-- n:census.min -->121<!-- /n -->, longest <!-- n:census.max -->461<!-- /n -->):

- Open disputes among them: <!-- n:census.openDisputes -->0<!-- /n -->.
- <!-- n:census.deliveredUnpaid -->4<!-- /n --> hold work that was delivered or approved and never paid.
- <!-- n:census.archived -->21<!-- /n --> already have their token balance archived by Soroban state expiry. Nobody can release those until someone restores the entry.

Source: a census of all <!-- n:census.escrows -->1,441<!-- /n --> Trustless Work escrows ever deployed on mainnet, read at ledger <!-- n:census.ledger -->66,049,966<!-- /n --> (<!-- n:census.time -->2026-12-17 20:59 UTC<!-- /n -->). Test-like escrows are excluded. Method, queries and caveats are in [census/README.md](census/README.md).

A developer in İzmir delivers an online menu in Spanish, English and Turkish for a café in Valparaíso. The owner goes quiet. With Otorga the escrow says "released 3 days after delivery unless you object". On day 3 anyone triggers it, the developer is paid, and Trustless Work takes its 0.3%.

The reverse also works. A client in İzmir pays a developer in Bogotá who never delivers. On the deadline the money goes home by itself.

## Try it

- **Live demo:** <!-- n:link.try -->[`/try`](https://otorga.vercel.app/try)<!-- /n -->. Three scenarios on Stellar testnet, no wallet needed. Every button press is a transaction you can open on Stellar Expert.
- **Video:** <!-- n:video -->[watch the demo](https://youtu.be/UUs_JPsThGY)<!-- /n -->
- **Check every claim against the chain** (read-only, no keys, about 5 s):

  ```sh
  pnpm install && pnpm verify
  ```

  It checks four things:
  - the deployed contracts run the [SEP-55 release](https://github.com/RaYYeR220/otorga/releases) wasms;
  - every deal runs the account wasm it was created with;
  - every recorded transaction succeeded, or failed where a refusal was recorded;
  - every recorded USDC balance change happened, to the stroop.
- **On mainnet, with real USDC:** one deal ran all three clauses on <!-- n:mainnet.release -->[v0.2.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.2.0)<!-- /n -->:
  - silence released through Trustless Work directly: <!-- n:mainnet.tx.approve -->[`75037caa…`](https://stellar.expert/explorer/public/tx/75037caadfc3d38f7457f76d9b5fe1391f5ddf347132e42309514c56eefda196)<!-- /n -->, <!-- n:mainnet.tx.release -->[`83e28f79…`](https://stellar.expert/explorer/public/tx/83e28f797f7dc5b09cb33354c5c1dd5029d8227008e631cb0eb6790a12ada25c)<!-- /n -->, after an early attempt was refused on-chain: <!-- n:mainnet.tx.early -->[`b8e07734…`](https://stellar.expert/explorer/public/tx/b8e07734dcb764fa5db59e50d21ecdfec284115db677ba30d2a8d8ed917b6589)<!-- /n -->;
  - a missed deadline refunded: <!-- n:mainnet.tx.expire -->[`7a30f820…`](https://stellar.expert/explorer/public/tx/7a30f820e6cf7dbe9167a50a6414ef88df09ea4b480530b052d748dae9e87dd1)<!-- /n -->;
  - a milestone priced at <!-- n:mainnet.local -->80 CLP<!-- /n --> paid at the live Reflector rate: <!-- n:mainnet.tx.local -->[`2c04ee90…`](https://stellar.expert/explorer/public/tx/2c04ee90fa9d3c04bac111b5a69328cd9e779492a4a321a76ee4add7c604ed14)<!-- /n -->.
- **Proof:** [PROOF.md](PROOF.md) lists every recorded transaction by clause: <!-- n:testnet.tx -->88<!-- /n --> on testnet and <!-- n:mainnet.tx -->14<!-- /n --> on mainnet. [JUDGES.md](JUDGES.md) is a five-minute path through the demo.

## The clauses

| clause | how it fires | refused with |
|---|---|---|
| **Review window** | The provider calls `submit(i, evidence)`. After `review_secs` of silence, anyone calls Trustless Work's `approve_milestone` + `release_milestone_funds` directly, and the account authorizes both with `Proof::Rule`. `fire(i)` on the account does the same. | <!-- n:err.WindowOpen -->`WindowOpen` #105<!-- /n -->, <!-- n:err.NotSubmitted -->`NotSubmitted` #103<!-- /n -->, <!-- n:err.Disputed -->`Disputed` #106<!-- /n -->, <!-- n:err.Closed -->`Closed` #110<!-- /n --> |
| **Deadline** | After `deadline`, with nothing submitted, anyone calls `expire(i)`. The account opens the dispute on the escrow as approver. The referee, the escrow's dispute resolver, resolves it 100% to the client. The refund wins: a party dispute after the deadline is refused (<!-- n:err.DeadlinePassed -->`DeadlinePassed` #107<!-- /n -->), and the arbiter cannot rule on such a milestone (<!-- n:refErr.DeadlineRefund -->`DeadlineRefund` #204<!-- /n -->). | <!-- n:err.DeadlineNotReached -->`DeadlineNotReached` #108<!-- /n -->, <!-- n:err.AlreadySubmitted -->`AlreadySubmitted` #104<!-- /n -->, <!-- n:err.NoDeadline -->`NoDeadline` #109<!-- /n --> |
| **Local value** | `fire(i)` or `approve(i)` reads Reflector `lastprice` for the currency. The provider gets `min(owed, received)` first and the client the rest, in the same transaction. If the client cannot receive, its share waits for `claim()`. | <!-- n:err.NoPrice -->`NoPrice` #119<!-- /n -->, <!-- n:err.StalePrice -->`StalePrice` #120<!-- /n -->, <!-- n:err.BadPrice -->`BadPrice` #121<!-- /n -->. The direct path refuses it: <!-- n:err.LocalViaFire -->`LocalViaFire` #118<!-- /n --> |

People act through the account. The client calls `approve(i)` to release now. The client or the provider calls `dispute(i, by, reason)`, which stops the clock. Anyone calls the referee's `sweep()` once every milestone is closed, which returns what is left in the escrow (over-funding, stray transfers) to the client. The arbiter calls the referee's `rule(i, to_provider)` to split a disputed milestone (<!-- n:refErr.NotDisputed -->`NotDisputed` #201<!-- /n --> without a party dispute).

## How it uses Stellar

- **The account authorizes by rule.** `otorga-account` is a Soroban custom account. It implements `__check_auth` and holds four roles of a Trustless Work V1 escrow: approver, service provider, release signer and platform. When Trustless Work calls `require_auth` on it, `__check_auth` accepts `Proof::Rule`, a signature with no key material, but only when:
  - the entry authorizes exactly one call;
  - the call is to the bound escrow;
  - the function is on the allow-list;
  - the arguments name the account itself;
  - the clause holds on the account's own storage.

  So a keeper with no role calls Trustless Work's own functions, and nothing else is authorized. The check writes nothing. On the testnet build the Trustless Work fee address must be the official one.
- **The escrows are Trustless Work's own wasm.** The factory deploys each escrow from Trustless Work's installed V1 multi-release wasm, so indexers and the Trustless Work viewer see a normal escrow. Both deployed builds are handled: on testnet the fee address is a call parameter; on mainnet it is hardcoded and the call arguments differ.
- **Reflector v7.1 FX.** The local amount is valued with `lastprice(Asset::Other(symbol))` (USD per unit, 14 decimals). It fails closed when the price is missing, non-positive or older than <!-- n:const.maxPriceAge -->900<!-- /n --> s. The escrow is left untouched.
- **Binding is checked in the constructor.** The account's `__constructor` refuses to exist unless:
  - the escrow runs Trustless Work's own wasm for the lineage (<!-- n:err.NotTrustlessWork -->`NotTrustlessWork` #123<!-- /n -->);
  - its roles name this account and its referee (<!-- n:err.NotBound -->`NotBound` #100<!-- /n -->);
  - its token, amounts and receivers match the terms (<!-- n:err.TermsMismatch -->`TermsMismatch` #101<!-- /n -->);
  - the terms themselves are sane (<!-- n:err.BadTerms -->`BadTerms` #122<!-- /n -->): a review window of at least <!-- n:const.minReview -->30<!-- /n --> s, a future deadline, an arbiter who is not a party.
- **Deterministic deploys and drop-in.** `create_deal` deploys the escrow, referee and account in one transaction at addresses derived from the creator, the terms and a salt. For an escrow created elsewhere, such as the Trustless Work dApp or API, `predict(creator, terms, salt)` gives the addresses to put in its roles, and `attach` deploys the account and referee for it. The addresses commit to the exact terms, so the clauses cannot change after the escrow is funded.
- **State expiry.** The keeper extends the TTL of every entry a payout needs (the escrow instance, Trustless Work's escrow data, the escrow's USDC balance, the account and referee) and sends `RestoreFootprint` for archived ones before acting.
- **SEP-55 verified build.** On each `v*` tag GitHub Actions builds the wasms with `source_repo` in their contract meta, attests the build (SLSA provenance) and publishes them. The deploy scripts install exactly those release assets after checking their sha256.

## Architecture

Solid arrows run today, on testnet and mainnet. The dotted arrow is built but not yet verified with a real account.

```mermaid
flowchart LR
  client([Client]) -- "create_deal" --> factory
  client -- "approve / dispute" --> account
  provider([Provider]) -- "submit" --> account
  arbiter([Arbiter]) -- "rule" --> referee
  keeper([Keeper: GitHub cron or anyone]) -- "approve_milestone, release_milestone_funds,<br/>dispute_milestone (Proof::Rule)" --> escrow
  keeper -- "fire / expire" --> account
  keeper -- "ExtendFootprintTTL / RestoreFootprint" --> escrow

  subgraph soroban [Soroban]
    factory[otorga-factory] -- "deploys" --> escrow
    factory -- "deploys" --> account
    factory -- "deploys" --> referee
    escrow[Trustless Work V1 escrow<br/>Trustless Work's own wasm] -- "require_auth → __check_auth" --> account
    account[otorga-account<br/>approver · service provider<br/>release signer · platform] -- "lastprice" --> reflector[Reflector FX v7.1]
    referee[otorga-referee<br/>dispute resolver] -- "resolve_milestone_dispute" --> escrow
    escrow -- "transfer" --> usdc[USDC]
  end

  web[Web app: /try · /deal · /proof] -- "SDK" --> account
  studio[Studio: Cavos login, gasless] --> account
```

- **Mainnet:** <!-- n:mainnet.status -->deployed: factory [`CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ`](https://stellar.expert/explorer/public/contract/CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ), [v0.2.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.2.0)<!-- /n -->.
- **Studio:** a real Google sign-in through Cavos created a testnet wallet with no XLM of its own: Cavos sponsored the account and its USDC trustline ([`e6c3e900…`](https://stellar.expert/explorer/testnet/tx/e6c3e900f149c18c1469560576edc8be570ca2c7805a7b7cdbef0aaae5d09d4e), [`ba51a07e…`](https://stellar.expert/explorer/testnet/tx/ba51a07ef2d44be918914ced378757670e255953bf9cbd56359fc157179bdfc5)), and the Studio faucet funded it ([`8c6af6b1…`](https://stellar.expert/explorer/testnet/tx/8c6af6b1abc2ab3aa5bf00e64cfc0c263ac6866b9d23991ee7a6ba8b540c0c8f)). Creating and funding a deal from that wallet goes through the same relay; it has run end to end with keys set up like Cavos accounts.

## SDK

```ts
import { Otorga, keypairSigner } from "@otorga/sdk";

const client = new Otorga({ network: "testnet", signer: keypairSigner(process.env.CLIENT_SECRET!) });
const deal = await client.createDeal({
  title: "Online menu in ES/EN/TR",
  provider: "G…",
  arbiter: "G…",
  milestones: [
    { amount: 100_0000000n, reviewSecs: 3 * 86_400, deadline: 0, settlement: { kind: "token" } },
    { amount: 25_0000000n, reviewSecs: 3 * 86_400, deadline: 0,
      settlement: { kind: "local", currency: "BRL", amount: 100_0000000n } }, // R$100, 25 USDC buffer
  ],
});
await client.fund(deal, 125_0000000n);

// later, anyone:
const keeper = new Otorga({ network: "testnet", signer: keypairSigner(process.env.KEEPER_SECRET!) });
for (const { i, action } of await keeper.due(deal.account)) {
  if (action === "Release") await keeper.fireNative(deal, i); // Trustless Work called directly, Proof::Rule
  else await keeper.expire(deal, i);
}
```

`cavosSigner(wallet)` signs with a [Cavos](https://cavos.xyz) Stellar wallet. The full API is in [packages/sdk](packages/sdk/README.md).

## Keeper and MCP

- **Keeper.** `npx otorga-keeper --network testnet --once` fires due clauses and keeps deals from expiring. It prints one JSON line per action. The repository runs it every 5 minutes ([keeper.yml](.github/workflows/keeper.yml)), and anyone can run their own. See [packages/keeper](packages/keeper/README.md).
- **MCP.** `otorga-mcp` gives agents `otorga_quote_local`, `otorga_get_deal`, `otorga_due`, `otorga_fire` and `otorga_create_deal`. See [packages/mcp](packages/mcp/README.md).

## Repository

| path | what |
|---|---|
| `contracts/otorga-account` | the custom account: clauses, `__check_auth`, local-value settlement |
| `contracts/otorga-referee` | the escrow's dispute resolver: deadline refunds, arbiter rulings |
| `contracts/otorga-factory` | `create_deal`, `predict`, `attach` |
| `contracts/otorga-common` | shared types and the adapter for both Trustless Work V1 builds |
| `contracts/fixtures` | the real on-chain Trustless Work and Reflector wasms the tests run against |
| `packages/sdk` · `packages/keeper` · `packages/mcp` | TypeScript client, keeper, MCP server |
| `apps/web` | the site: landing, `/try`, `/deal/<account>`, `/proof`, `/studio` |
| `census/` · `results/` | the mainnet census and every number the docs cite |
| `deployments/` | contract IDs and every live run with its transactions |
| `scripts/` | deploy, live runs, `verify-onchain`, docs and numbers rendering (`pnpm run numbers`, `pnpm run docs`) |

<!-- n:tests.total -->101<!-- /n --> test cases: <!-- n:tests.contracts -->70<!-- /n --> contract tests and <!-- n:tests.packages -->31<!-- /n --> package tests. The contract tests run on the real deployed Trustless Work and Reflector wasms, and the decisive authorization tests use hand-built authorization entries, never mocked auth.

## Run locally

```sh
# contracts (Rust + stellar-cli 30)
cd contracts && stellar contract build && cargo test

# packages
pnpm install && pnpm -r build && pnpm -r test

# keeper dry run against testnet (no key needed)
npx otorga-keeper --network testnet --once --dry-run

# deploy your own testnet factory from the release wasms
node scripts/deploy.mjs testnet --release v0.1.0 --identity <stellar-cli identity>
```

## Honest limits

- **Not audited.** It has had one independent review (Dec 18). Every finding is fixed in v0.2.0 or documented; see [SECURITY.md](SECURITY.md#independent-review-dec-18).
- **Mainnet proof, not mainnet users.** On mainnet, one deal ran the three clauses between the project's own keys with <!-- n:mainnet.usdc -->0.32<!-- /n --> USDC. Nobody outside the project has used it with real funds.
- **The demo and the scheduled keeper are testnet only.** `/try` runs on testnet, and there is no "run it on mainnet" button. The repository's keeper cron covers testnet; on mainnet anyone can run `npx otorga-keeper --network mainnet --once` with their own key.
- **The arbiter is one named address**, a person or a contract. There are no panels or juries, and there is no fallback if the arbiter disappears.
- **On Stellar mainnet, the escrow's token must be one that Trustless Work's fee account trusts.** Otorga deals use USDC, which it does.
- **Local value follows Reflector's 5-minute feed** and refuses prices older than <!-- n:const.maxPriceAgeMin -->15<!-- /n --> minutes. A milestone can wait for a fresh round; it never pays at a stale rate.
- **Trustless Work V1 only.** V2 escrows (multi-approver) are not supported yet.
- **The repository's keeper is a GitHub Actions cron.** Every clause is permissionless, so anyone can run their own keeper.
- **SEP-55 on stellar.expert:** <!-- n:sep55 -->not shown as verified yet: the v0.2.0 wasms carry `source_repo` and GitHub build attestations, and stellar.expert accepted the release's validation requests, but on 2026-12-19 its mainnet contract pages did not yet show the contracts as verified. ([factory on stellar.expert](https://stellar.expert/explorer/public/contract/CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ))<!-- /n -->
- **The census counts what the chain shows.** <!-- n:census.kindfi -->7<!-- /n --> of the <!-- n:census.count -->22<!-- /n --> stalled escrows are Kindfi donation pots that may still be fundraising. In <!-- n:census.sameRoles -->10<!-- /n -->, one address is both approver and service provider. See [census/README.md](census/README.md).

## Upstream

- [Trustless Work #132](https://github.com/Trustless-Work/trustlesswork-smart-contract-stellar/issues/132#issuecomment-7866549198): a working pattern for deadlines and review windows on today's escrows, and the custom-account pitfall it avoids (authorization trees with sub-invocations that never run).
- [Trustless Work #143](https://github.com/Trustless-Work/trustlesswork-smart-contract-stellar/issues/143): "Stalled escrows on mainnet: 21 of 22 have their balance entry archived", from the census.

## License

MIT
