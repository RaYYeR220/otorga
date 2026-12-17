# Otorga

> *Quien calla, otorga.* — *Sükût ikrardan gelir.* Silence is consent.

Trustless Work escrows that pay when the client goes quiet.

Otorga is a Soroban account that sits in the roles of a [Trustless Work](https://www.trustlesswork.com) V1 multi-release escrow and lets the escrow act by clauses:

- **Review window** — after the provider delivers a milestone, if the client neither approves nor objects in time, anyone may release it.
- **Deadline** — if a milestone is not delivered by its deadline, anyone may refund it to the client.
- **Local value** — a milestone priced in BRL, ARS, MXN, TRY, CLP… is paid at the live [Reflector](https://reflector.network) rate, the rest goes back to the client, in one transaction.

Work in progress.

| | |
|---|---|
| `contracts/` | Soroban contracts: `otorga-account` (custom account, the clauses), `otorga-referee` (dispute resolver), `otorga-factory` |
| `packages/sdk` | `@otorga/sdk`, TypeScript client |
| `packages/keeper` | `otorga-keeper`, fires due clauses and keeps escrows from expiring |
| `packages/mcp` | `otorga-mcp`, MCP tools for agents |
| `deployments/` | contract IDs and every live run with its transactions |

## License

MIT
