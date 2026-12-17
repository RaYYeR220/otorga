// Install the Otorga wasms and deploy the factory.
//
//   stellar contract build            (in contracts/)
//   node scripts/deploy.mjs testnet   (OTORGA_DEPLOYER=<stellar-cli identity>, default otorga-testnet)
//
// Writes deployments/<network>.json.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const NETWORKS = {
  testnet: {
    passphrase: "Test SDF Network ; September 2015",
    rpc: "https://soroban-testnet.stellar.org",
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
    twWasm: "2ddb5ef1f8f029ea93313ed7a6886f763eda7287d8a08bacc0a427ab0aa1dc1f",
    lineage: "Mainnet",
    usdc: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
    usdcIssuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    reflectorFx: "CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC",
    explorer: "https://stellar.expert/explorer/public",
  },
};

const network = process.argv[2] ?? "testnet";
const net = NETWORKS[network];
if (!net) throw new Error(`unknown network ${network}`);
const deployer = process.env.OTORGA_DEPLOYER ?? `otorga-${network}`;
const root = new URL("../", import.meta.url);
const wasmPath = (name) => new URL(`contracts/target/wasm32v1-none/release/${name}.wasm`, root);

// common flags go before any `--` (constructor arguments follow it)
const stellar = ([group, cmd, ...rest]) =>
  execFileSync("stellar", [group, cmd, "--network", network, "--source", deployer, "-q", ...rest], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();

const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

function upload(name) {
  const path = wasmPath(name);
  const hash = stellar(["contract", "upload", "--wasm", path.pathname.replace(/^\/([A-Za-z]:)/, "$1")]);
  if (hash !== sha256(path)) throw new Error(`${name}: uploaded ${hash}, local ${sha256(path)}`);
  console.log(`installed ${name} ${hash}`);
  return hash;
}

const accountWasm = upload("otorga_account");
const refereeWasm = upload("otorga_referee");
const factoryWasm = upload("otorga_factory");

const factory = stellar([
  "contract", "deploy", "--wasm-hash", factoryWasm, "--alias", `otorga-factory-${network}`, "--",
  "--account_wasm", accountWasm,
  "--referee_wasm", refereeWasm,
  "--tw_wasm", net.twWasm,
  "--lineage", JSON.stringify(net.lineage),
]);
console.log(`factory ${factory}`);

const deployerAddress = execFileSync("stellar", ["keys", "address", deployer], { encoding: "utf8" }).trim();
const out = {
  network,
  passphrase: net.passphrase,
  rpc: net.rpc,
  explorer: net.explorer,
  deployedAt: new Date().toISOString(),
  deployer: deployerAddress,
  factory,
  wasm: { account: accountWasm, referee: refereeWasm, factory: factoryWasm, trustlessWorkEscrow: net.twWasm },
  lineage: net.lineage,
  usdc: { contract: net.usdc, issuer: net.usdcIssuer },
  reflectorFx: net.reflectorFx,
};
writeFileSync(new URL(`deployments/${network}.json`, root), JSON.stringify(out, null, 2) + "\n");
console.log(`wrote deployments/${network}.json`);
