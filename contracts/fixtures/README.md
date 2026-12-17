# Fixtures

Real on-chain wasms, used as test fixtures so every contract test runs against the code that is actually deployed.

| file | sha256 (= on-chain wasm hash) | source |
|---|---|---|
| `tw_v1_multi_testnet.wasm` | `5618791548edfc44074e4b79e5d1b29f5712ff98eead12d22fb4d7f04d4edbf2` | Trustless Work V1 multi-release, testnet lineage (TW fee address is a call parameter) |
| `tw_v1_multi_mainnet.wasm` | `2ddb5ef1f8f029ea93313ed7a6886f763eda7287d8a08bacc0a427ab0aa1dc1f` | Trustless Work V1 multi-release, mainnet lineage (TW fee address hardcoded) |
| `reflector_v7.wasm` | `25fc306065cbb9b05461db78ec259802cb916053ba5b3ab911b0a72dd1a81439` | Reflector oracle v7.1 "Pulse" |

Re-fetch and check:

```sh
stellar contract fetch --wasm-hash <hash> --network mainnet -o <file>
sha256sum contracts/fixtures/*.wasm
```
