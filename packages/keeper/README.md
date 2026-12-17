# @otorga/keeper

Permissionless keeper for Otorga deals. Each pass, for every deal the factory knows:

1. **keeps it alive** — restores archived entries and extends the ones within 30 days of expiry (escrow instance, Trustless Work's escrow data, the escrow's token balance entry, the Otorga account and referee, the shared wasm code). A Trustless Work escrow's data starts with the network's minimum TTL; once its token balance entry is archived nothing can pay out until someone restores it.
2. **fires due clauses** — `Release` on token milestones through Trustless Work directly (the account authorizes with `Proof::Rule`, falling back to `account.fire`), `Release` on local-value milestones through `account.fire` (Reflector settlement), `Expire` through `account.expire` (referee refund).

One JSON line per action.

```sh
OTORGA_KEEPER_SECRET=S… npx otorga-keeper --network testnet --once
npx otorga-keeper --network testnet --once --dry-run      # plan only, no key
npx otorga-keeper --network testnet --interval 300        # loop
```

Options: `--account C…` (repeatable, default every factory deal), `--threshold-days 30`, `--extend-days 90`, `--rpc-url`.

The repository runs it every 5 minutes on GitHub Actions (`.github/workflows/keeper.yml`).
