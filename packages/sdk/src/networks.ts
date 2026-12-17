/** Where Otorga lives on each network. Testnet mirrors `deployments/testnet.json`. */
export type Network = "testnet" | "mainnet";

export interface NetworkConfig {
  network: Network;
  passphrase: string;
  rpcUrl: string;
  explorer: string;
  /** Otorga factory contract (undefined until deployed). */
  factory?: string;
  wasm: { account?: string; referee?: string; factory?: string; trustlessWorkEscrow: string };
  /** Trustless Work build: the testnet build takes the fee address as a call parameter. */
  lineage: { Testnet: string } | "Mainnet";
  usdc: { contract: string; issuer: string };
  /** Reflector FX oracle (USD per unit, 14 decimals). */
  reflectorFx: string;
}

export const networks: Record<Network, NetworkConfig> = {
  testnet: {
    network: "testnet",
    passphrase: "Test SDF Network ; September 2015",
    rpcUrl: "https://soroban-testnet.stellar.org",
    explorer: "https://stellar.expert/explorer/testnet",
    factory: "CBKCIBTPOPNT5RMZKMQTDI62K625F6CPU53SG6ULLLFCWQY3255VVZIT",
    wasm: {
      account: "bb4d08a953d653343a2e3662fc294d499788f9d3554ff0201d87994214020b02",
      referee: "889c55ba0c11979f967d2e9c7c585c34e0f7954b25b23fd4346b19f82fad5a75",
      factory: "b72ea6f84e568dff8fdb86fe1b59bb13dd331b17c0495f7a6d82b3697868e09d",
      trustlessWorkEscrow: "5618791548edfc44074e4b79e5d1b29f5712ff98eead12d22fb4d7f04d4edbf2",
    },
    lineage: { Testnet: "GA6KH5VWPCHBOEF63X57SPX6T4H366YFFKKGCVDBTXT2N7JVL6PJCK7G" },
    usdc: {
      contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
      issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    },
    reflectorFx: "CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W",
  },
  mainnet: {
    network: "mainnet",
    passphrase: "Public Global Stellar Network ; September 2015",
    rpcUrl: "https://mainnet.sorobanrpc.com",
    explorer: "https://stellar.expert/explorer/public",
    factory: undefined,
    wasm: { trustlessWorkEscrow: "2ddb5ef1f8f029ea93313ed7a6886f763eda7287d8a08bacc0a427ab0aa1dc1f" },
    lineage: "Mainnet",
    usdc: {
      contract: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
      issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    },
    reflectorFx: "CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC",
  },
};

/** Trustless Work fee address to pass on the testnet build, `undefined` on mainnet. */
export function twFeeAddress(cfg: NetworkConfig): string | undefined {
  return typeof cfg.lineage === "object" ? cfg.lineage.Testnet : undefined;
}
