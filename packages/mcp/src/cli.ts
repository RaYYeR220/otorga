#!/usr/bin/env node
/**
 * Otorga MCP server on stdio.
 *   OTORGA_NETWORK=testnet|mainnet (default testnet), OTORGA_SECRET=S… (for tools that send
 *   transactions), OTORGA_RPC_URL (optional).
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { type Network, Otorga, keypairSigner } from "@otorga/sdk";

import { createServer } from "./server.js";

const otorga = new Otorga({
  network: (process.env.OTORGA_NETWORK as Network) ?? "testnet",
  rpcUrl: process.env.OTORGA_RPC_URL,
  signer: process.env.OTORGA_SECRET ? keypairSigner(process.env.OTORGA_SECRET) : undefined,
});
await createServer(otorga).connect(new StdioServerTransport());
