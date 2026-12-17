# @otorga/sdk

TypeScript client for [Otorga](https://github.com/RaYYeR220/otorga): Trustless Work escrows on Stellar that release when the client goes quiet, refund on a missed deadline, and settle exact local-currency value through Reflector.

```ts
import { Otorga, keypairSigner } from "@otorga/sdk";

const client = new Otorga({ network: "testnet", signer: keypairSigner(process.env.CLIENT_SECRET!) });

// a Trustless Work escrow + its Otorga account + referee, in one transaction
const deal = await client.createDeal({
  title: "Logo for Café Valparaíso",
  provider: "G…",
  arbiter: "G…",
  milestones: [
    { amount: 100_0000000n, reviewSecs: 3 * 86_400, deadline: 0, settlement: { kind: "token" } },
    { amount: 25_0000000n, reviewSecs: 3 * 86_400, deadline: 0,
      settlement: { kind: "local", currency: "BRL", amount: 100_0000000n } }, // R$100, buffer 25 USDC
  ],
});
await client.fund(deal, 125_0000000n);
```

| method | who | what |
|---|---|---|
| `createDeal(terms, { salt? })` | creator | factory deploys escrow + account + referee |
| `fund(deal, amount)` | anyone | Trustless Work `fund_escrow` |
| `submit(deal, i, evidence)` | provider | starts the review window |
| `approve(deal, i)` | client | release now |
| `dispute(deal, i, reason)` | client or provider | stops the clock; the arbiter rules |
| `rule(deal, i, toProvider)` | arbiter | split through the referee |
| `fire(deal, i)` | anyone | release after the window passed in silence (settles local value) |
| `fireNative(deal, i)` | anyone | same, by calling Trustless Work directly with the account's `Proof::Rule` |
| `expire(deal, i)` | anyone | refund an undelivered milestone after its deadline |
| `getDeal(account)`, `due(account, now?)` | read | terms, clause state, escrow flags; what a keeper can do |
| `quoteLocal(currency, amount)` | read | token value at the live Reflector rate |
| `predict(creator, salt)`, `attach(escrow, terms, salt)` | integrator | bind Otorga to an escrow created elsewhere |

Signers: `keypairSigner(secret)` or `cavosSigner(wallet)` for a [Cavos](https://cavos.xyz) Stellar wallet (`session.wallet("stellar")`).

Errors are `OtorgaError` with the contract code and name (`WindowOpen`, `Disputed`, `StalePrice`…).
