# @otorga/mcp

MCP server (stdio) for Otorga.

| tool | what |
|---|---|
| `otorga_quote_local` | local amount → USDC at the live Reflector rate |
| `otorga_get_deal` | terms, clause state, escrow flags and balance |
| `otorga_due` | clauses anyone may fire now |
| `otorga_fire` | fire one (needs a signer) |
| `otorga_create_deal` | create (and optionally fund) a deal (needs a signer) |

```json
{
  "mcpServers": {
    "otorga": {
      "command": "npx",
      "args": ["otorga-mcp"],
      "env": { "OTORGA_NETWORK": "testnet", "OTORGA_SECRET": "S…" }
    }
  }
}
```
