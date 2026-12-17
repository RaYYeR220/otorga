import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Otorga } from "@otorga/sdk";
import { describe, expect, it } from "vitest";

import { createServer, fromUnits, toUnits } from "../src/server.js";

async function connect() {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(new Otorga({ network: "testnet" })).connect(a);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(b);
  return client;
}

describe("otorga MCP", () => {
  it("lists its tools", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      "otorga_quote_local",
      "otorga_get_deal",
      "otorga_due",
      "otorga_fire",
      "otorga_create_deal",
    ]);
    expect(tools.map((t) => ({ name: t.name, required: t.inputSchema.required, properties: Object.keys(t.inputSchema.properties ?? {}) }))).toMatchSnapshot();
  });

  it("refuses to send without a signer", async () => {
    const client = await connect();
    const r = await client.callTool({
      name: "otorga_create_deal",
      arguments: {
        title: "x",
        provider: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
        arbiter: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
        milestones: [{ amount: "1", review_hours: 1 }],
      },
    });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toContain("OTORGA_SECRET");
  });

  it("converts decimal amounts", () => {
    expect(toUnits("12.5")).toBe(125_000_000n);
    expect(toUnits("0.0000001")).toBe(1n);
    expect(fromUnits(8_740_248n)).toBe("0.8740248");
    expect(fromUnits(100_000_000n)).toBe("10");
    expect(() => toUnits("1.23456789")).toThrow();
  });
});
