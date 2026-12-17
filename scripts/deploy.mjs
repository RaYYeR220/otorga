// Install the Otorga wasms and deploy the factory.
//
//   node scripts/deploy.mjs testnet --release v0.1.0     install the SEP-55 release wasms (canonical)
//   node scripts/deploy.mjs testnet                      install the local build (contracts/target)
//   node scripts/deploy.mjs mainnet --release v0.1.0 --plan   read-only: what it would cost
//
// Options: --identity <stellar-cli identity> (default otorga-<network>), --plan.
// Writes deployments/<network>.json (the previous deployment is kept under "previous").
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { Account, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";

import { fetchRelease } from "./lib/release.mjs";

export const NETWORKS = {
  testnet: {
    passphrase: "Test SDF Network ; September 2015",
    rpc: "https://soroban-testnet.stellar.org",
    horizon: "https://horizon-testnet.stellar.org",
    twWasm: "5618791548edfc44074e4b79e5d1b29f5712ff98eead12d22fb4d7f04d4edbf2",
    lineage: { Testnet: "GA6KH5VWPCHBOEF63X57SPX6T4H366YFFKKGCVDBTXT2N7JVL6PJCK7G" },
    usdc: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
    usdcIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    reflectorFx: "CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W",
    explorer: "https://stellar.expert/explorer/testnet",
  },
  mainnet: {
    passphrase: "Public Global Stellar Network ; September 2015",
    rpc: "https://mainnet.sorobanrpc.com",
    horizon: "https://horizon.stellar.org",
    twWasm: "2ddb5ef1f8f029ea93313ed7a6886f763eda7287d8a08bacc0a427ab0aa1dc1f",
    lineage: "Mainnet",
    usdc: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
    usdcIssuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    reflectorFx: "CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC",
    explorer: "https://stellar.expert/explorer/public",
  },
};

const root = new URL("../", import.meta.url);
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const toPath = (u) => fileURLToPath(u);

/** The three wasm files to install: release assets (sha256-checked) or the local build. */
export async function wasmFiles(release) {
  if (release) {
    const r = await fetchRelease(release, toPath(new URL(`scripts/.release/${release}`, root)));
    return { account: r.otorga_account, referee: r.otorga_referee, factory: r.otorga_factory };
  }
  const local = (name) => {
    const path = toPath(new URL(`contracts/target/wasm32v1-none/release/${name}.wasm`, root));
    return { file: `${name}.wasm`, path, hash: sha256(readFileSync(path)) };
  };
  return { account: local("otorga_account"), referee: local("otorga_referee"), factory: local("otorga_factory") };
}

/** Does the account exist on the network? (Horizon) */
export async function accountExists(network, address) {
  const r = await fetch(`${NETWORKS[network].horizon}/accounts/${address}`);
  return r.ok;
}

/**
 * Read-only cost estimate: simulate the three uploads (minimum resource fee, mostly the rent of
 * the code entries for the network's minimum TTL). Uses `source` if it exists, else a public account.
 */
export async function planCost(network, files, source) {
  const net = NETWORKS[network];
  const server = new rpc.Server(net.rpc);
  const src = (await accountExists(network, source)) ? source : "GBWWSOATPLIC72ZBOIM7WJCT7VCAHNWW4QUBZ2H4FORMCCIUM5ZVKSZN";
  const seq = (await server.getAccount(src)).sequenceNumber();
  const out = {};
  for (const [k, f] of Object.entries(files)) {
    const wasm = readFileSync(f.path);
    const tx = new TransactionBuilder(new Account(src, seq), { fee: "100", networkPassphrase: net.passphrase })
      .addOperation(Operation.uploadContractWasm({ wasm }))
      .setTimeout(60)
      .build();
    const sim = await server.simulateTransaction(tx);
    out[k] = rpc.Api.isSimulationError(sim)
      ? { file: f.file, error: sim.error.slice(0, 160) }
      : { file: f.file, bytes: wasm.length, xlm: Number(sim.minResourceFee) / 1e7 };
  }
  return out;
}

export async function deploy({ network, release, identity }) {
  const net = NETWORKS[network];
  if (!net) throw new Error(`unknown network ${network}`);
  const files = await wasmFiles(release);
  // common flags go before any `--` (constructor arguments follow it)
  const stellar = ([group, cmd, ...rest]) =>
    execFileSync(
      "stellar",
      [group, cmd, "--rpc-url", net.rpc, "--network-passphrase", net.passphrase, "--source", identity, "-q", ...rest],
      { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
    ).trim();

  const installed = {};
  for (const [k, f] of Object.entries(files)) {
    const hash = stellar(["contract", "upload", "--wasm", f.path]);
    if (hash !== f.hash) throw new Error(`${f.file}: installed ${hash}, expected ${f.hash}`);
    installed[k] = hash;
    console.log(`installed ${f.file} ${hash}`);
  }
  const factory = stellar([
    "contract", "deploy", "--wasm-hash", installed.factory, "--alias", `otorga-factory-${network}`, "--",
    "--account_wasm", installed.account,
    "--referee_wasm", installed.referee,
    "--tw_wasm", net.twWasm,
    "--lineage", JSON.stringify(net.lineage),
  ]);
  console.log(`factory ${factory}`);

  const file = new URL(`deployments/${network}.json`, root);
  const before = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
  const previous = before
    ? [...(before.previous ?? []), { factory: before.factory, wasm: before.wasm, release: before.release ?? null, deployedAt: before.deployedAt }]
    : [];
  const out = {
    network,
    passphrase: net.passphrase,
    rpc: net.rpc,
    horizon: net.horizon,
    explorer: net.explorer,
    deployedAt: new Date().toISOString(),
    deployer: execFileSync("stellar", ["keys", "address", identity], { encoding: "utf8" }).trim(),
    release: release ? { tag: release, url: `https://github.com/RaYYeR220/otorga/releases/tag/${release}` } : null,
    factory,
    wasm: { account: installed.account, referee: installed.referee, factory: installed.factory, trustlessWorkEscrow: net.twWasm },
    lineage: net.lineage,
    usdc: { contract: net.usdc, issuer: net.usdcIssuer },
    reflectorFx: net.reflectorFx,
    previous,
  };
  writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log(`wrote deployments/${network}.json`);
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { release: { type: "string" }, identity: { type: "string" }, plan: { type: "boolean", default: false } },
  });
  const network = positionals[0] ?? "testnet";
  const identity = values.identity ?? `otorga-${network}`;
  if (values.plan) {
    const files = await wasmFiles(values.release);
    const address = execFileSync("stellar", ["keys", "address", identity], { encoding: "utf8" }).trim();
    console.log(JSON.stringify(await planCost(network, files, address), null, 2));
  } else {
    await deploy({ network, release: values.release, identity });
  }
}
