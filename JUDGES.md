# Five minutes with Otorga

Everything below runs on Stellar testnet with real Trustless Work escrows and the live Reflector feed. You need no wallet and no key.

## 1. The client goes quiet: <!-- n:link.try.quiet -->[`/try?s=quiet`](https://otorga.vercel.app/try?s=quiet)<!-- /n -->

1. Press **Start**. The page creates a Trustless Work escrow with an Otorga account and referee, then funds it with <!-- n:demo.amount -->1<!-- /n --> USDC. The review window is <!-- n:demo.review -->60<!-- /n --> seconds.
2. Press **Deliver**. The provider calls `submit(0, evidence)` on the account, and the escrow's milestone status becomes `submitted`.
3. Press **Try to fire early**. A keeper with no role calls Trustless Work's own `approve_milestone`. Trustless Work asks the Otorga account to authorize, and the account's `__check_auth` answers <!-- n:err.WindowOpen -->`WindowOpen` #105<!-- /n -->. A recorded example on-chain: <!-- n:testnet.tx.early -->[`9928864e…`](https://stellar.expert/explorer/testnet/tx/9928864eb15373bf3da392686fd8104c5958cc34d2214f9f0a284a01cd80cd52)<!-- /n --> (look for *failed account authentication with error … #105*).
4. Wait <!-- n:demo.review -->60<!-- /n --> seconds and do nothing. That is the client staying quiet.
5. Press **Fire now**. Two transactions go to the **Trustless Work escrow contract**: `approve_milestone` then `release_milestone_funds`. Recorded examples: <!-- n:testnet.tx.approve -->[`8437c8e8…`](https://stellar.expert/explorer/testnet/tx/8437c8e8b195afdb9713f5c221463ce282cb9f2c725c9e61ad884b661459d755)<!-- /n -->, <!-- n:testnet.tx.release -->[`7d704501…`](https://stellar.expert/explorer/testnet/tx/7d704501dd8af63637b19b7687a49424e8a45fa09da592a624f9e25bf2e8f465)<!-- /n -->. What to look for on Stellar Expert:
   - The source account is the keeper, which holds no role in the escrow.
   - The only authorization entry belongs to the Otorga account, and its signature is `{vec:[{symbol:"Rule"}]}`. No key signed for the approver.
   - The provider receives <!-- n:demo.net -->0.997<!-- /n --> USDC. Trustless Work's fee wallet receives <!-- n:demo.fee -->0.003<!-- /n -->.

## 2. Priced in pesos: <!-- n:link.try.pesos -->[`/try?s=pesos`](https://otorga.vercel.app/try?s=pesos)<!-- /n -->

The milestone is worth <!-- n:demo.local -->20 MXN<!-- /n --> and the escrow holds a USDC buffer. After the window, **Fire now** calls `fire(0)` on the account. In one transaction it:

- reads Reflector `lastprice(Other("<!-- n:demo.currency -->MXN<!-- /n -->"))`;
- releases the escrow to the account;
- pays the provider exactly <!-- n:demo.local -->20 MXN<!-- /n --> at that rate;
- sends the rest of the buffer back to the client.

A recorded example on the BRL feed: <!-- n:testnet.tx.local -->[`f02deb7d…`](https://stellar.expert/explorer/testnet/tx/f02deb7d2250cc49312575b500657a9e425535e219170a6bad75ffe906041d5b)<!-- /n -->. The account never holds funds after the transaction. A price older than <!-- n:const.maxPriceAgeMin -->15<!-- /n --> minutes is refused with <!-- n:err.StalePrice -->`StalePrice` #120<!-- /n --> and the escrow is left untouched.

## 3. Never delivered: <!-- n:link.try.never -->[`/try?s=never`](https://otorga.vercel.app/try?s=never)<!-- /n -->

The milestone is due in <!-- n:demo.deadline -->90<!-- /n --> seconds, and the provider never shows up.

1. **Try to refund early** is refused with <!-- n:err.DeadlineNotReached -->`DeadlineNotReached` #108<!-- /n -->.
2. After the deadline, **Refund now** runs `expire(0)`. The account opens the dispute on Trustless Work as approver, and the Otorga referee (the escrow's dispute resolver) resolves it 100% to the client.

Recorded examples: <!-- n:testnet.tx.dispute -->[`7dcc7d09…`](https://stellar.expert/explorer/testnet/tx/7dcc7d09f0f1b903d30469c0dd2a94e9dd06d2a6aa9139f988d61d9ff6316f93)<!-- /n --> (the dispute, opened directly on Trustless Work with `Proof::Rule`) and <!-- n:testnet.tx.expire -->[`8830a398…`](https://stellar.expert/explorer/testnet/tx/8830a39805b14ff3ab2a06efec1744dafe0d415f0bb99e9de128261cfac0c734)<!-- /n --> (the refund).

## 4. Check every claim yourself

```sh
git clone https://github.com/RaYYeR220/otorga && cd otorga
pnpm install && pnpm verify
```

The check is read-only, needs no keys and takes about 5 seconds. It confirms four things:

- the factory runs the [SEP-55 release](https://github.com/RaYYeR220/otorga/releases) wasm and deploys the release's account and referee;
- every recorded deal runs the account wasm of its deployment;
- all <!-- n:testnet.tx -->48<!-- /n --> recorded testnet transactions succeeded, or failed where a refusal was recorded;
- every recorded USDC balance change happened, to the stroop, according to Horizon.

[PROOF.md](PROOF.md) lists every one of those transactions by clause.

## 5. Why this matters: the census

On mainnet, <!-- n:census.count -->22<!-- /n --> Trustless Work escrows hold <!-- n:census.usdc -->435.00<!-- /n --> USDC and have not moved for a median of <!-- n:census.median -->161<!-- /n --> days. None of them has an open dispute. <!-- n:census.archived -->21<!-- /n --> already have their balance archived.

[census/README.md](census/README.md) has the method, the exact queries, the table of all <!-- n:census.stalled -->29<!-- /n --> stalled escrows and the caveats. The data is in [results/census.json](results/census.json).

## 6. Code map: five files

| file | what to read |
|---|---|
| [`contracts/otorga-account/src/auth.rs`](contracts/otorga-account/src/auth.rs) | `check_rule`: what `Proof::Rule` allows (escrow, function, arguments, fee address, clause) |
| [`contracts/otorga-account/src/lib.rs`](contracts/otorga-account/src/lib.rs) | the clauses (`submit`, `approve`, `dispute`, `fire`, `expire`, `due`) and the constructor's binding check |
| [`contracts/otorga-account/src/local.rs`](contracts/otorga-account/src/local.rs) | Reflector quote, fail-closed staleness, the split |
| [`contracts/otorga-referee/src/lib.rs`](contracts/otorga-referee/src/lib.rs) | deadline refund on the account's word, the arbiter's ruling |
| [`packages/sdk/src/client.ts`](packages/sdk/src/client.ts) | `native()`: record simulation → `Proof::Rule` → enforce simulation → submit |

The tests that pin each behaviour are listed in [SECURITY.md](SECURITY.md). Every claim and its evidence is in [CLAIMS.md](CLAIMS.md).
