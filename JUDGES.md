# Five minutes with Otorga

Everything below runs on Stellar testnet with real Trustless Work escrows and the live Reflector feed. You need no wallet and no key.

## 1. The client goes quiet: <!-- n:link.try.quiet -->[`/try?s=quiet`](https://otorga.vercel.app/try?s=quiet)<!-- /n -->

1. Press **Start**. The page creates a Trustless Work escrow with an Otorga account and referee, then funds it with <!-- n:demo.amount -->1<!-- /n --> USDC. The review window is <!-- n:demo.review -->60<!-- /n --> seconds.
2. Press **Deliver**. The provider calls `submit(0, evidence)` on the account, and the escrow's milestone status becomes `submitted`.
3. Press **Try to fire early**. A keeper with no role calls Trustless Work's own `approve_milestone`. Trustless Work asks the Otorga account to authorize, and the account's `__check_auth` answers <!-- n:err.WindowOpen -->`WindowOpen` #105<!-- /n -->. A recorded example on-chain: <!-- n:testnet.tx.early -->[`a1aea4f2…`](https://stellar.expert/explorer/testnet/tx/a1aea4f2147a7d430d46d7767b49fc8aad85bf0a408ba8624e58fa2bcf3f17cf)<!-- /n --> (look for *failed account authentication with error … #105*).
4. Wait <!-- n:demo.review -->60<!-- /n --> seconds and do nothing. That is the client staying quiet.
5. Press **Fire now**. Two transactions go to the **Trustless Work escrow contract**: `approve_milestone` then `release_milestone_funds`. Recorded examples: <!-- n:testnet.tx.approve -->[`49b26362…`](https://stellar.expert/explorer/testnet/tx/49b26362790028ada9a80ff1e1a3ef9fa2d33d35bcd9b4c655154b072cdcf2f6)<!-- /n -->, <!-- n:testnet.tx.release -->[`7bd8c20a…`](https://stellar.expert/explorer/testnet/tx/7bd8c20abc0b3f974e875b29db2da9004bc350844a792c319235dd6735bfc9ea)<!-- /n -->. What to look for on Stellar Expert:
   - The source account is the keeper, which holds no role in the escrow.
   - The only authorization entry belongs to the Otorga account, and its signature is `{vec:[{symbol:"Rule"}]}`. No key signed for the approver.
   - The provider receives <!-- n:demo.net -->0.997<!-- /n --> USDC. Trustless Work's fee wallet receives <!-- n:demo.fee -->0.003<!-- /n -->.

## 2. Priced in pesos: <!-- n:link.try.pesos -->[`/try?s=pesos`](https://otorga.vercel.app/try?s=pesos)<!-- /n -->

The milestone is worth <!-- n:demo.local -->20 MXN<!-- /n --> and the escrow holds a USDC buffer. After the window, **Fire now** calls `fire(0)` on the account. In one transaction it:

- reads Reflector `lastprice(Other("<!-- n:demo.currency -->MXN<!-- /n -->"))`;
- releases the escrow to the account;
- pays the provider exactly <!-- n:demo.local -->20 MXN<!-- /n --> at that rate;
- sends the rest of the buffer back to the client.

A recorded example on the BRL feed: <!-- n:testnet.tx.local -->[`cb8d04b0…`](https://stellar.expert/explorer/testnet/tx/cb8d04b066cb044b5897ad4574a28a282b2f2128e35fa194a1e0469fa9a0d7ec)<!-- /n -->. The account never holds funds after the transaction. A price older than <!-- n:const.maxPriceAgeMin -->15<!-- /n --> minutes is refused with <!-- n:err.StalePrice -->`StalePrice` #120<!-- /n --> and the escrow is left untouched.

## 3. Never delivered: <!-- n:link.try.never -->[`/try?s=never`](https://otorga.vercel.app/try?s=never)<!-- /n -->

The milestone is due in <!-- n:demo.deadline -->90<!-- /n --> seconds, and the provider never shows up.

1. **Try to refund early** is refused with <!-- n:err.DeadlineNotReached -->`DeadlineNotReached` #108<!-- /n -->.
2. After the deadline, **Refund now** runs `expire(0)`. The account opens the dispute on Trustless Work as approver, and the Otorga referee (the escrow's dispute resolver) resolves it 100% to the client.

Recorded examples: <!-- n:testnet.tx.dispute -->[`bdfeca35…`](https://stellar.expert/explorer/testnet/tx/bdfeca359cb287f12c7f866842315a9e47a5b1c0340608a78dad35002dc723de)<!-- /n --> (the dispute, opened directly on Trustless Work with `Proof::Rule`) and <!-- n:testnet.tx.expire -->[`c476a0a4…`](https://stellar.expert/explorer/testnet/tx/c476a0a401e1d9adcc3630780a90d87ab35a0fcca9a9fa1044eec200616b9b51)<!-- /n --> (the refund).

## 4. Check every claim yourself

```sh
git clone https://github.com/RaYYeR220/otorga && cd otorga
pnpm install && pnpm verify
```

The check is read-only, needs no keys and takes about 5 seconds. It confirms four things:

- the factory runs the [SEP-55 release](https://github.com/RaYYeR220/otorga/releases) wasm and deploys the release's account and referee;
- every recorded deal runs the account wasm of its deployment;
- all <!-- n:testnet.tx -->88<!-- /n --> recorded testnet transactions succeeded, or failed where a refusal was recorded;
- every recorded USDC balance change happened, to the stroop, according to Horizon.

[PROOF.md](PROOF.md) lists every one of those transactions by clause.

The same three clauses also ran once on **mainnet** with real USDC: release after silence <!-- n:mainnet.tx.release -->[`83e28f79…`](https://stellar.expert/explorer/public/tx/83e28f797f7dc5b09cb33354c5c1dd5029d8227008e631cb0eb6790a12ada25c)<!-- /n --> (early attempt refused: <!-- n:mainnet.tx.early -->[`b8e07734…`](https://stellar.expert/explorer/public/tx/b8e07734dcb764fa5db59e50d21ecdfec284115db677ba30d2a8d8ed917b6589)<!-- /n -->), deadline refund <!-- n:mainnet.tx.expire -->[`7a30f820…`](https://stellar.expert/explorer/public/tx/7a30f820e6cf7dbe9167a50a6414ef88df09ea4b480530b052d748dae9e87dd1)<!-- /n -->, Chilean pesos at the Reflector rate <!-- n:mainnet.tx.local -->[`2c04ee90…`](https://stellar.expert/explorer/public/tx/2c04ee90fa9d3c04bac111b5a69328cd9e779492a4a321a76ee4add7c604ed14)<!-- /n -->.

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
