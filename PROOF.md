# Proof

Every transaction below is recorded in `deployments/<network>-runs.json`. `pnpm verify` re-checks all of them read-only: each one's status and each USDC balance change it was recorded with.

## Release

The contracts are built by GitHub Actions on a version tag (SEP-55). Each wasm carries `source_repo=github:RaYYeR220/otorga` in its contract meta and a signed build provenance attestation.

<!-- n:block.release -->
| wasm | sha256 |
|---|---|
| [`otorga_account_v0.1.0.wasm`](https://github.com/RaYYeR220/otorga/releases/download/v0.1.0/otorga_account_v0.1.0.wasm) | `ddeb1422e2a1aaf37d530ea30e1a97ba37afb09d68a7ae329467bbec5ffbd7d0` |
| [`otorga_referee_v0.1.0.wasm`](https://github.com/RaYYeR220/otorga/releases/download/v0.1.0/otorga_referee_v0.1.0.wasm) | `e855adb13eb7bf9b06b9adf2ef0703d0a40621c0b54a92c4b4783ff8f310963d` |
| [`otorga_factory_v0.1.0.wasm`](https://github.com/RaYYeR220/otorga/releases/download/v0.1.0/otorga_factory_v0.1.0.wasm) | `95c1ff52be33c40b91356d51d59cc7361cd9f11ed630fe93a057e0e2dac20cef` |
<!-- /n -->

```sh
gh attestation verify otorga_account_v0.1.0.wasm -R RaYYeR220/otorga
```

## Testnet

<!-- n:block.contracts.testnet -->
| | |
|---|---|
| factory | [`CBXD4YUHZK6Y336Z4QCHM36L5NBOCMJ26FSXZSSEZRWUKRGFXV3W5FYJ`](https://stellar.expert/explorer/testnet/contract/CBXD4YUHZK6Y336Z4QCHM36L5NBOCMJ26FSXZSSEZRWUKRGFXV3W5FYJ) |
| contracts built from | [release v0.1.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.1.0) (SEP-55 build, [attestations](https://github.com/RaYYeR220/otorga/attestations)) |
| otorga-account wasm | `ddeb1422e2a1aaf37d530ea30e1a97ba37afb09d68a7ae329467bbec5ffbd7d0` |
| otorga-referee wasm | `e855adb13eb7bf9b06b9adf2ef0703d0a40621c0b54a92c4b4783ff8f310963d` |
| otorga-factory wasm | `95c1ff52be33c40b91356d51d59cc7361cd9f11ed630fe93a057e0e2dac20cef` |
| Trustless Work escrow wasm | `5618791548edfc44074e4b79e5d1b29f5712ff98eead12d22fb4d7f04d4edbf2` |
| USDC | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |
| Reflector FX oracle | [`CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W`](https://stellar.expert/explorer/testnet/contract/CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W) |
| earlier factory (2026-12-17, pre-release build) | [`CBKCIBTPOPNT5RMZKMQTDI62K625F6CPU53SG6ULLLFCWQY3255VVZIT`](https://stellar.expert/explorer/testnet/contract/CBKCIBTPOPNT5RMZKMQTDI62K625F6CPU53SG6ULLLFCWQY3255VVZIT) |
<!-- /n -->

<!-- n:block.proof.testnet -->
#### Review window: released after silence (12)

| run | step | transaction |
|---|---|---|
| e2e · 2026-12-17 21:00 | keeper -> TW approve_milestone(0) with Proof::Rule | [`eb9d3a82…`](https://stellar.expert/explorer/testnet/tx/eb9d3a82197d0812b29cc6bd29879b50cc788da0b0abec8a4a1b93267c4562aa) |
| e2e · 2026-12-17 21:00 | keeper -> TW release_milestone_funds(0) with Proof::Rule | [`9d895354…`](https://stellar.expert/explorer/testnet/tx/9d8953547d793a09bd219e67ee93154794bae3c180511f45744500ff8b87d987) |
| e2e · 2026-12-17 21:43 | keeper -> TW approve_milestone(0) with Proof::Rule | [`8437c8e8…`](https://stellar.expert/explorer/testnet/tx/8437c8e8b195afdb9713f5c221463ce282cb9f2c725c9e61ad884b661459d755) |
| e2e · 2026-12-17 21:43 | keeper -> TW release_milestone_funds(0) with Proof::Rule | [`7d704501…`](https://stellar.expert/explorer/testnet/tx/7d704501dd8af63637b19b7687a49424e8a45fa09da592a624f9e25bf2e8f465) |
| sdk · 2026-12-17 21:14 | keeper -> TW approve_milestone(0), Proof::Rule | [`bd230280…`](https://stellar.expert/explorer/testnet/tx/bd2302803be510b33839e4db9ec9ad27fc08c5f299bc6b3139b8c83387295596) |
| sdk · 2026-12-17 21:14 | keeper -> TW release_milestone_funds(0), Proof::Rule | [`ac4db2a9…`](https://stellar.expert/explorer/testnet/tx/ac4db2a9de45773cd94a0b910e0a0c7dc2a671767e691812f8092dc09e529b25) |
| sdk · 2026-12-17 21:38 | keeper -> TW approve_milestone(0), Proof::Rule | [`a7c5df53…`](https://stellar.expert/explorer/testnet/tx/a7c5df537a147e8c80471cced7f87facd21cc1dc7445bc41dc7ed7f6b17f1656) |
| sdk · 2026-12-17 21:38 | keeper -> TW release_milestone_funds(0), Proof::Rule | [`61bae63a…`](https://stellar.expert/explorer/testnet/tx/61bae63a6e26fa38d38a1a8ff4d53f64860b7a19619b7099526755c3232e8381) |
| keeper · 2026-12-17 21:18 | keeper approve_milestone(0) on CALXZ4Q5…, native path | [`ba54b7f1…`](https://stellar.expert/explorer/testnet/tx/ba54b7f15d7b9d05340805c6ea2e228af1f9385a84197a755a81572095b3f4c9) |
| keeper · 2026-12-17 21:18 | keeper release_milestone_funds(0) on CALXZ4Q5…, native path | [`0841302a…`](https://stellar.expert/explorer/testnet/tx/0841302a12cbedab71290e00855bc11711ad92100d6b1041b58e8c3887fb29ee) |
| rehearsal · 2026-12-17 21:51 | [A] keeper -> TW approve_milestone(0), Proof::Rule | [`fcead164…`](https://stellar.expert/explorer/testnet/tx/fcead16495fec08eea7bacab252ea71b5ec2c5192b8d13b50b9b5a5e1a84475a) |
| rehearsal · 2026-12-17 21:51 | [A] keeper -> TW release_milestone_funds(0), Proof::Rule | [`7932d061…`](https://stellar.expert/explorer/testnet/tx/7932d0611344b690caef9d517751434d4fa4a6646b47dff2deca40f218bcf45b) |

#### Deadline: refunded when nothing was delivered (6)

| run | step | transaction |
|---|---|---|
| e2e · 2026-12-17 21:00 | keeper -> TW dispute_milestone(1) with Proof::Rule after the deadline | [`fba527e1…`](https://stellar.expert/explorer/testnet/tx/fba527e14ae3d8221dd09939006b78f96f96e2d4460334a227f350f28e4bc0cb) |
| e2e · 2026-12-17 21:00 | account.expire(1) -> referee resolves 100% to the client | [`fc6ae5dc…`](https://stellar.expert/explorer/testnet/tx/fc6ae5dcb6445bc4934da370251b8f66b33a354e180ed7ae017c3f922abef481) |
| e2e · 2026-12-17 21:43 | keeper -> TW dispute_milestone(1) with Proof::Rule after the deadline | [`7dcc7d09…`](https://stellar.expert/explorer/testnet/tx/7dcc7d09f0f1b903d30469c0dd2a94e9dd06d2a6aa9139f988d61d9ff6316f93) |
| e2e · 2026-12-17 21:43 | account.expire(1) -> referee resolves 100% to the client | [`8830a398…`](https://stellar.expert/explorer/testnet/tx/8830a39805b14ff3ab2a06efec1744dafe0d415f0bb99e9de128261cfac0c734) |
| rehearsal · 2026-12-17 21:51 | [B] keeper -> TW dispute_milestone(0) after the deadline, Proof::Rule | [`bd642a0f…`](https://stellar.expert/explorer/testnet/tx/bd642a0f5f4d06b07540de2ecf12761e80c8a5deb3a93030ac02982ce4c4e025) |
| rehearsal · 2026-12-17 21:51 | [B] account.expire(0) -> referee refunds the client | [`3d52e718…`](https://stellar.expert/explorer/testnet/tx/3d52e718cb9f919a9865f6c1203b631100889248c2c0d2530a02118afc193d16) |

#### Local value: paid at the Reflector rate (3)

| run | step | transaction |
|---|---|---|
| e2e · 2026-12-17 21:00 | account.fire(2) local value R$5.00 at the Reflector BRL rate | [`e8e8a743…`](https://stellar.expert/explorer/testnet/tx/e8e8a743f69a8a2c1d29205f8b5aa06ef6a58bae34affe4e147fd64238a4103c) |
| e2e · 2026-12-17 21:43 | account.fire(2) local value R$5.00 at the Reflector BRL rate | [`f02deb7d…`](https://stellar.expert/explorer/testnet/tx/f02deb7d2250cc49312575b500657a9e425535e219170a6bad75ffe906041d5b) |
| rehearsal · 2026-12-17 21:51 | [C] account.fire(0): 1 BRL at the Reflector rate | [`b905589b…`](https://stellar.expert/explorer/testnet/tx/b905589b0757d9c040b91cc30cf2c88ebab5de5264b8a4be898d062fc07cf407) |

#### Refused on-chain (too early) (2)

| run | step | transaction |
|---|---|---|
| e2e · 2026-12-17 21:00 | keeper -> TW approve_milestone(0) inside the review window (refused) | [`6929ab00…`](https://stellar.expert/explorer/testnet/tx/6929ab0018d75bb75867b8d81e0cc8066d326e38bb76e6512575f7dd7af01c78) |
| e2e · 2026-12-17 21:43 | keeper -> TW approve_milestone(0) inside the review window (refused) | [`9928864e…`](https://stellar.expert/explorer/testnet/tx/9928864eb15373bf3da392686fd8104c5958cc34d2214f9f0a284a01cd80cd52) |

#### Deal setup: create, fund, deliver (22)

| run | step | transaction |
|---|---|---|
| e2e · 2026-12-17 21:00 | factory.create_deal (TW escrow + account + referee) | [`e7fdda20…`](https://stellar.expert/explorer/testnet/tx/e7fdda208453ba6e06681ed39f8cf1fa0681c733c1ca28911abd64db6f970ca2) |
| e2e · 2026-12-17 21:00 | trustless-work.fund_escrow 3.5 USDC (client) | [`8d3d461a…`](https://stellar.expert/explorer/testnet/tx/8d3d461a5ad73c4edb4c5ade4b197ddde6b6ce4a9e6574d5bb37310e609181cf) |
| e2e · 2026-12-17 21:00 | account.submit(0) (provider) | [`fe679b5f…`](https://stellar.expert/explorer/testnet/tx/fe679b5f14de7d9bce46c435b6872e2215442e7d85a617a49159a2e7502b6c53) |
| e2e · 2026-12-17 21:00 | account.submit(2) (provider) | [`79d2015b…`](https://stellar.expert/explorer/testnet/tx/79d2015bce99b31ef9b607cc35270e2fd87b518d7ca2fd50587a0378fd58b276) |
| e2e · 2026-12-17 21:43 | factory.create_deal (TW escrow + account + referee) | [`c8403aee…`](https://stellar.expert/explorer/testnet/tx/c8403aee58a9b385adff96fd6eb141bb30d167473988b6429ddd2340b82e78b0) |
| e2e · 2026-12-17 21:43 | trustless-work.fund_escrow 3.5 USDC (client) | [`3ae98f70…`](https://stellar.expert/explorer/testnet/tx/3ae98f70d6742682cd641d76955231f3dd23b0fea04caeee9a622a380342110e) |
| e2e · 2026-12-17 21:43 | account.submit(0) (provider) | [`9c432ca1…`](https://stellar.expert/explorer/testnet/tx/9c432ca1296931d04d18e47c8177021f65ffe35a576d28a4e733f6844f29dce0) |
| e2e · 2026-12-17 21:43 | account.submit(2) (provider) | [`81ed12ec…`](https://stellar.expert/explorer/testnet/tx/81ed12ece481436a94a93db9d40160f2fdccc576a570e845f314e044bb7ca87f) |
| sdk · 2026-12-17 21:14 | createDeal | [`c69e9892…`](https://stellar.expert/explorer/testnet/tx/c69e98921ad9c619d021607f673eef6d4e7387d13930340fb5bb073ac603c5d4) |
| sdk · 2026-12-17 21:14 | fund | [`40e1551b…`](https://stellar.expert/explorer/testnet/tx/40e1551b22e7f08a6d36c841a681c82112006dec4499bd6fda87b2a6775998cb) |
| sdk · 2026-12-17 21:14 | submit(0) | [`7ac2a0c4…`](https://stellar.expert/explorer/testnet/tx/7ac2a0c45dbbbc9da643e52b3b4b8d996dfebe421bc1d140f14fde2163a23fbf) |
| sdk · 2026-12-17 21:38 | createDeal | [`5a6b551a…`](https://stellar.expert/explorer/testnet/tx/5a6b551a1f75e6a55aac212dc239b6dd950da81c4b879844fc6bc9c444c81890) |
| sdk · 2026-12-17 21:38 | fund | [`f48d9ac7…`](https://stellar.expert/explorer/testnet/tx/f48d9ac7271608c631b121905b7f3e51943164ebc512933932e92ed15ac72918) |
| sdk · 2026-12-17 21:38 | submit(0) | [`72ee64b8…`](https://stellar.expert/explorer/testnet/tx/72ee64b888ab87be92f9e45fec9c6311de2b9f02f42e5b5cce9be8854cd320e1) |
| rehearsal · 2026-12-17 21:51 | [A] createDeal | [`26658c6c…`](https://stellar.expert/explorer/testnet/tx/26658c6c484c1402f4c7dadc86c6dcc6e66e5870a68f18882a49a885870c52ad) |
| rehearsal · 2026-12-17 21:51 | [A] fund 0.20 USDC | [`dff17a24…`](https://stellar.expert/explorer/testnet/tx/dff17a24a1bcaa07b533dfb1ea659f5553e44507c5e55af1e181fcb05b0fb46f) |
| rehearsal · 2026-12-17 21:51 | [B] createDeal | [`35482cc7…`](https://stellar.expert/explorer/testnet/tx/35482cc783582bfa34f4875f0a95f8dc5e26ff67d382e9bf521cdec40e043542) |
| rehearsal · 2026-12-17 21:51 | [B] fund 0.10 USDC | [`641ad180…`](https://stellar.expert/explorer/testnet/tx/641ad180663a61168e5001e9ef9c4a9956667fe0c32fc30c124ea6dbc1159591) |
| rehearsal · 2026-12-17 21:51 | [C] createDeal | [`bca003c2…`](https://stellar.expert/explorer/testnet/tx/bca003c2165de9c68179b9a5c12af24516d84a3b42913192a342e54491f9c69f) |
| rehearsal · 2026-12-17 21:51 | [C] fund 0.30 USDC | [`8998b04d…`](https://stellar.expert/explorer/testnet/tx/8998b04d32144a41145c303ec2d048a49e0617ed1796413efad2232504d720dc) |
| rehearsal · 2026-12-17 21:51 | [A] submit(0) | [`d648423b…`](https://stellar.expert/explorer/testnet/tx/d648423b8f6b5cc6c3312c7e5c4cefc0f0c184aa77ca0e3f23c108f0ab4c8f78) |
| rehearsal · 2026-12-17 21:51 | [C] submit(0) | [`64ce8fb6…`](https://stellar.expert/explorer/testnet/tx/64ce8fb63d3a44e779e88b11be553a72994509d4dfee19436c60fb7299e53211) |

#### Keeper upkeep: TTL extension (3)

| run | step | transaction |
|---|---|---|
| keeper · 2026-12-17 21:18 | keeper extend (code.trustless-work) | [`2393fb6c…`](https://stellar.expert/explorer/testnet/tx/2393fb6c1aa8d14c922367ba65838660fe62442cd114f0281cf5e1937567d9d0) |
| keeper · 2026-12-17 21:18 | keeper extend (escrow.instance, escrow.data) on CBH4HA6M… | [`11b282c3…`](https://stellar.expert/explorer/testnet/tx/11b282c30d2b647ce60ca405977ffa30e7d9a9dc7e8630b6f15b030e22b8f6aa) |
| keeper · 2026-12-17 21:18 | keeper extend (escrow.instance, escrow.data, escrow.balance) on CALXZ4Q5… | [`fe660dd4…`](https://stellar.expert/explorer/testnet/tx/fe660dd40c2b9b446b07d59db68a932e3e6a3ac022acd994d79d3f8bfdc16a10) |
<!-- /n -->

## Mainnet

<!-- n:block.contracts.mainnet -->
_not deployed yet: the scripts are ready (`scripts/deploy-mainnet.mjs`, `scripts/mainnet-runs.mjs`); mainnet rows appear here and in `pnpm verify` once they run_
<!-- /n -->

<!-- n:block.proof.mainnet -->

<!-- /n -->
