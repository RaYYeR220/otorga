# Proof

Every transaction below is recorded in `deployments/<network>-runs.json`. `pnpm verify` re-checks all of them read-only: each one's status and each USDC balance change it was recorded with.

## Release

The contracts are built by GitHub Actions on a version tag (SEP-55). Each wasm carries `source_repo=github:RaYYeR220/otorga` in its contract meta and a signed build provenance attestation.

<!-- n:block.release -->
| wasm | sha256 |
|---|---|
| [`otorga_account_v0.2.0.wasm`](https://github.com/RaYYeR220/otorga/releases/download/v0.2.0/otorga_account_v0.2.0.wasm) | `73cf1f5d90a4a773cc1e1cb8b20f329a1edadc1e082db4d2616263aa56db29be` |
| [`otorga_referee_v0.2.0.wasm`](https://github.com/RaYYeR220/otorga/releases/download/v0.2.0/otorga_referee_v0.2.0.wasm) | `8684b06f8e6937348a37b99a82e449a8c9a92b8ed78994db3888b3b0dc772990` |
| [`otorga_factory_v0.2.0.wasm`](https://github.com/RaYYeR220/otorga/releases/download/v0.2.0/otorga_factory_v0.2.0.wasm) | `5b45d074ba32e9f21cd1abfd13883c7848ef16d76441aefb52ae5a8a31569a77` |
<!-- /n -->

```sh
gh attestation verify otorga_account_v0.1.0.wasm -R RaYYeR220/otorga
```

## Testnet

<!-- n:block.contracts.testnet -->
| | |
|---|---|
| factory | [`CCQQG4OFD53AVPIEKRNCTK232NGABYPSN44DBIPFCW6XTFX4TTHL5YTR`](https://stellar.expert/explorer/testnet/contract/CCQQG4OFD53AVPIEKRNCTK232NGABYPSN44DBIPFCW6XTFX4TTHL5YTR) |
| contracts built from | [release v0.2.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.2.0) (SEP-55 build, [attestations](https://github.com/RaYYeR220/otorga/attestations)) |
| otorga-account wasm | `73cf1f5d90a4a773cc1e1cb8b20f329a1edadc1e082db4d2616263aa56db29be` |
| otorga-referee wasm | `8684b06f8e6937348a37b99a82e449a8c9a92b8ed78994db3888b3b0dc772990` |
| otorga-factory wasm | `5b45d074ba32e9f21cd1abfd13883c7848ef16d76441aefb52ae5a8a31569a77` |
| Trustless Work escrow wasm | `5618791548edfc44074e4b79e5d1b29f5712ff98eead12d22fb4d7f04d4edbf2` |
| USDC | [`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |
| Reflector FX oracle | [`CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W`](https://stellar.expert/explorer/testnet/contract/CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W) |
| earlier factory (2026-12-17, pre-release build) | [`CBKCIBTPOPNT5RMZKMQTDI62K625F6CPU53SG6ULLLFCWQY3255VVZIT`](https://stellar.expert/explorer/testnet/contract/CBKCIBTPOPNT5RMZKMQTDI62K625F6CPU53SG6ULLLFCWQY3255VVZIT) |
| earlier factory (2026-12-17, v0.1.0) | [`CBXD4YUHZK6Y336Z4QCHM36L5NBOCMJ26FSXZSSEZRWUKRGFXV3W5FYJ`](https://stellar.expert/explorer/testnet/contract/CBXD4YUHZK6Y336Z4QCHM36L5NBOCMJ26FSXZSSEZRWUKRGFXV3W5FYJ) |
<!-- /n -->

<!-- n:block.proof.testnet -->
#### Review window: released after silence (20)

| run | step | transaction |
|---|---|---|
| e2e · 2026-12-17 21:00 | keeper -> TW approve_milestone(0) with Proof::Rule | [`eb9d3a82…`](https://stellar.expert/explorer/testnet/tx/eb9d3a82197d0812b29cc6bd29879b50cc788da0b0abec8a4a1b93267c4562aa) |
| e2e · 2026-12-17 21:00 | keeper -> TW release_milestone_funds(0) with Proof::Rule | [`9d895354…`](https://stellar.expert/explorer/testnet/tx/9d8953547d793a09bd219e67ee93154794bae3c180511f45744500ff8b87d987) |
| e2e · 2026-12-17 21:43 | keeper -> TW approve_milestone(0) with Proof::Rule | [`8437c8e8…`](https://stellar.expert/explorer/testnet/tx/8437c8e8b195afdb9713f5c221463ce282cb9f2c725c9e61ad884b661459d755) |
| e2e · 2026-12-17 21:43 | keeper -> TW release_milestone_funds(0) with Proof::Rule | [`7d704501…`](https://stellar.expert/explorer/testnet/tx/7d704501dd8af63637b19b7687a49424e8a45fa09da592a624f9e25bf2e8f465) |
| e2e · 2026-12-18 20:40 | keeper -> TW approve_milestone(0) with Proof::Rule | [`49b26362…`](https://stellar.expert/explorer/testnet/tx/49b26362790028ada9a80ff1e1a3ef9fa2d33d35bcd9b4c655154b072cdcf2f6) |
| e2e · 2026-12-18 20:40 | keeper -> TW release_milestone_funds(0) with Proof::Rule | [`7bd8c20a…`](https://stellar.expert/explorer/testnet/tx/7bd8c20abc0b3f974e875b29db2da9004bc350844a792c319235dd6735bfc9ea) |
| sdk · 2026-12-17 21:14 | keeper -> TW approve_milestone(0), Proof::Rule | [`bd230280…`](https://stellar.expert/explorer/testnet/tx/bd2302803be510b33839e4db9ec9ad27fc08c5f299bc6b3139b8c83387295596) |
| sdk · 2026-12-17 21:14 | keeper -> TW release_milestone_funds(0), Proof::Rule | [`ac4db2a9…`](https://stellar.expert/explorer/testnet/tx/ac4db2a9de45773cd94a0b910e0a0c7dc2a671767e691812f8092dc09e529b25) |
| sdk · 2026-12-17 21:38 | keeper -> TW approve_milestone(0), Proof::Rule | [`a7c5df53…`](https://stellar.expert/explorer/testnet/tx/a7c5df537a147e8c80471cced7f87facd21cc1dc7445bc41dc7ed7f6b17f1656) |
| sdk · 2026-12-17 21:38 | keeper -> TW release_milestone_funds(0), Proof::Rule | [`61bae63a…`](https://stellar.expert/explorer/testnet/tx/61bae63a6e26fa38d38a1a8ff4d53f64860b7a19619b7099526755c3232e8381) |
| sdk · 2026-12-18 20:43 | keeper -> TW approve_milestone(0), Proof::Rule | [`04236f96…`](https://stellar.expert/explorer/testnet/tx/04236f96d63e8c9b50eac9b5e82bdb8f7616ef5dec052564c4b47149be092414) |
| sdk · 2026-12-18 20:43 | keeper -> TW release_milestone_funds(0), Proof::Rule | [`1fc05b6a…`](https://stellar.expert/explorer/testnet/tx/1fc05b6ac3256b580ca25499d42f04c05d7312b4e53ac55b13501652ac081ae4) |
| keeper · 2026-12-17 21:18 | keeper approve_milestone(0) on CALXZ4Q5…, native path | [`ba54b7f1…`](https://stellar.expert/explorer/testnet/tx/ba54b7f15d7b9d05340805c6ea2e228af1f9385a84197a755a81572095b3f4c9) |
| keeper · 2026-12-17 21:18 | keeper release_milestone_funds(0) on CALXZ4Q5…, native path | [`0841302a…`](https://stellar.expert/explorer/testnet/tx/0841302a12cbedab71290e00855bc11711ad92100d6b1041b58e8c3887fb29ee) |
| rehearsal · 2026-12-17 21:51 | [A] keeper -> TW approve_milestone(0), Proof::Rule | [`fcead164…`](https://stellar.expert/explorer/testnet/tx/fcead16495fec08eea7bacab252ea71b5ec2c5192b8d13b50b9b5a5e1a84475a) |
| rehearsal · 2026-12-17 21:51 | [A] keeper -> TW release_milestone_funds(0), Proof::Rule | [`7932d061…`](https://stellar.expert/explorer/testnet/tx/7932d0611344b690caef9d517751434d4fa4a6646b47dff2deca40f218bcf45b) |
| rehearsal · 2026-12-18 20:49 | [A] keeper -> TW approve_milestone(0), Proof::Rule | [`1c8818a7…`](https://stellar.expert/explorer/testnet/tx/1c8818a7f7579bc3314e8c43549b65cf2b3815637189e1467c044cd39b58ec58) |
| rehearsal · 2026-12-18 20:49 | [A] keeper -> TW release_milestone_funds(0), Proof::Rule | [`1bd40cd0…`](https://stellar.expert/explorer/testnet/tx/1bd40cd0be0f733cc13a963a19d23bff55fa52aba0bebdddab5daa34515ff618) |
| rehearsal · 2026-12-19 12:01 | keeper -> TW approve_milestone(0), Proof::Rule | [`4907fa51…`](https://stellar.expert/explorer/testnet/tx/4907fa512299398e278f050befe81ca51a2a9802aaa4b3993399b2ba5c8924a9) |
| rehearsal · 2026-12-19 12:01 | keeper -> TW release_milestone_funds(0), Proof::Rule | [`0a1cf74b…`](https://stellar.expert/explorer/testnet/tx/0a1cf74b6ec0423458f0723d8c81ec9c45d4181443853c13dd2d8ef82d546c1a) |

#### Deadline: refunded when nothing was delivered (12)

| run | step | transaction |
|---|---|---|
| e2e · 2026-12-17 21:00 | keeper -> TW dispute_milestone(1) with Proof::Rule after the deadline | [`fba527e1…`](https://stellar.expert/explorer/testnet/tx/fba527e14ae3d8221dd09939006b78f96f96e2d4460334a227f350f28e4bc0cb) |
| e2e · 2026-12-17 21:00 | account.expire(1) -> referee resolves 100% to the client | [`fc6ae5dc…`](https://stellar.expert/explorer/testnet/tx/fc6ae5dcb6445bc4934da370251b8f66b33a354e180ed7ae017c3f922abef481) |
| e2e · 2026-12-17 21:43 | keeper -> TW dispute_milestone(1) with Proof::Rule after the deadline | [`7dcc7d09…`](https://stellar.expert/explorer/testnet/tx/7dcc7d09f0f1b903d30469c0dd2a94e9dd06d2a6aa9139f988d61d9ff6316f93) |
| e2e · 2026-12-17 21:43 | account.expire(1) -> referee resolves 100% to the client | [`8830a398…`](https://stellar.expert/explorer/testnet/tx/8830a39805b14ff3ab2a06efec1744dafe0d415f0bb99e9de128261cfac0c734) |
| e2e · 2026-12-18 20:40 | keeper -> TW dispute_milestone(1) with Proof::Rule after the deadline | [`bdfeca35…`](https://stellar.expert/explorer/testnet/tx/bdfeca359cb287f12c7f866842315a9e47a5b1c0340608a78dad35002dc723de) |
| e2e · 2026-12-18 20:40 | account.expire(1) -> referee resolves 100% to the client | [`c476a0a4…`](https://stellar.expert/explorer/testnet/tx/c476a0a401e1d9adcc3630780a90d87ab35a0fcca9a9fa1044eec200616b9b51) |
| rehearsal · 2026-12-17 21:51 | [B] keeper -> TW dispute_milestone(0) after the deadline, Proof::Rule | [`bd642a0f…`](https://stellar.expert/explorer/testnet/tx/bd642a0f5f4d06b07540de2ecf12761e80c8a5deb3a93030ac02982ce4c4e025) |
| rehearsal · 2026-12-17 21:51 | [B] account.expire(0) -> referee refunds the client | [`3d52e718…`](https://stellar.expert/explorer/testnet/tx/3d52e718cb9f919a9865f6c1203b631100889248c2c0d2530a02118afc193d16) |
| rehearsal · 2026-12-18 20:49 | [B] keeper -> TW dispute_milestone(0) after the deadline, Proof::Rule | [`2592ca16…`](https://stellar.expert/explorer/testnet/tx/2592ca16263d64ed5eb6b102c807e5aaabaa749a2ead52c9b2fc98057b896837) |
| rehearsal · 2026-12-18 20:49 | [B] account.expire(0) -> referee refunds the client | [`9fd65e26…`](https://stellar.expert/explorer/testnet/tx/9fd65e26959b928d72970837a7b8defc1b6864241d9090422e8fe4c656101df1) |
| rehearsal · 2026-12-19 12:01 | keeper -> TW dispute_milestone(1) after the deadline, Proof::Rule | [`aca9f806…`](https://stellar.expert/explorer/testnet/tx/aca9f8068e0a4ee38cb46c1a36c5180a56dd0865c50a432b415a05c4a4e921ec) |
| rehearsal · 2026-12-19 12:01 | account.expire(1) -> referee refunds the client | [`1757992c…`](https://stellar.expert/explorer/testnet/tx/1757992c22e11109d5680ada5f0a4f5585a2350ae9b1f8b5139ca05e1e5b7ac9) |

#### Local value: paid at the Reflector rate (6)

| run | step | transaction |
|---|---|---|
| e2e · 2026-12-17 21:00 | account.fire(2) local value R$5.00 at the Reflector BRL rate | [`e8e8a743…`](https://stellar.expert/explorer/testnet/tx/e8e8a743f69a8a2c1d29205f8b5aa06ef6a58bae34affe4e147fd64238a4103c) |
| e2e · 2026-12-17 21:43 | account.fire(2) local value R$5.00 at the Reflector BRL rate | [`f02deb7d…`](https://stellar.expert/explorer/testnet/tx/f02deb7d2250cc49312575b500657a9e425535e219170a6bad75ffe906041d5b) |
| e2e · 2026-12-18 20:40 | account.fire(2) local value R$5.00 at the Reflector BRL rate | [`cb8d04b0…`](https://stellar.expert/explorer/testnet/tx/cb8d04b066cb044b5897ad4574a28a282b2f2128e35fa194a1e0469fa9a0d7ec) |
| rehearsal · 2026-12-17 21:51 | [C] account.fire(0): 1 BRL at the Reflector rate | [`b905589b…`](https://stellar.expert/explorer/testnet/tx/b905589b0757d9c040b91cc30cf2c88ebab5de5264b8a4be898d062fc07cf407) |
| rehearsal · 2026-12-18 20:49 | [C] account.fire(0): 1 BRL at the Reflector rate | [`ba3d7b17…`](https://stellar.expert/explorer/testnet/tx/ba3d7b1785986cc96b8b118c4abda063d3147644f1f47a8c180d4da4d9da61c5) |
| rehearsal · 2026-12-19 12:01 | account.fire(2): 0.5 BRL at the Reflector rate | [`d6adb599…`](https://stellar.expert/explorer/testnet/tx/d6adb599109190b415dffc1f996dfc2f4cd158cd99e7459d52d0528bb98379c3) |

#### Refused on-chain (too early) (4)

| run | step | transaction |
|---|---|---|
| e2e · 2026-12-17 21:00 | keeper -> TW approve_milestone(0) inside the review window (refused) | [`6929ab00…`](https://stellar.expert/explorer/testnet/tx/6929ab0018d75bb75867b8d81e0cc8066d326e38bb76e6512575f7dd7af01c78) |
| e2e · 2026-12-17 21:43 | keeper -> TW approve_milestone(0) inside the review window (refused) | [`9928864e…`](https://stellar.expert/explorer/testnet/tx/9928864eb15373bf3da392686fd8104c5958cc34d2214f9f0a284a01cd80cd52) |
| e2e · 2026-12-18 20:40 | keeper -> TW approve_milestone(0) inside the review window (refused) | [`a1aea4f2…`](https://stellar.expert/explorer/testnet/tx/a1aea4f2147a7d430d46d7767b49fc8aad85bf0a408ba8624e58fa2bcf3f17cf) |
| rehearsal · 2026-12-19 12:01 | keeper -> TW approve_milestone(0) inside the review window (refused) | [`7edcc39f…`](https://stellar.expert/explorer/testnet/tx/7edcc39ff592b731bada3c6dc9b41672e94c61d829b26616d0f7e059c9799172) |

#### Leftover returned to the client (sweep) (1)

| run | step | transaction |
|---|---|---|
| keeper · 2026-12-18 20:50 | keeper sweep on CC3RG7TX… | [`5893e30c…`](https://stellar.expert/explorer/testnet/tx/5893e30c3cc5f21d02590c99d54b6eff2661f3aec8cd908f45d1859030706e40) |

#### Deal setup: create, fund, deliver (42)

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
| e2e · 2026-12-18 20:40 | factory.create_deal (TW escrow + account + referee) | [`23c75ec5…`](https://stellar.expert/explorer/testnet/tx/23c75ec51e102ecc7742816bb5519242d9fa5dfde6b7471f516c942b50a70335) |
| e2e · 2026-12-18 20:40 | trustless-work.fund_escrow 3.5 USDC (client) | [`b9a57647…`](https://stellar.expert/explorer/testnet/tx/b9a576476ecda4133bca4ce4cac4949cce79816cb779f3f9cb2225a36672f455) |
| e2e · 2026-12-18 20:40 | account.submit(0) (provider) | [`8e65ce80…`](https://stellar.expert/explorer/testnet/tx/8e65ce805eaed7809ba22fc2136cbd406e46f393bb1048eb859f5a81d9c8ef39) |
| e2e · 2026-12-18 20:40 | account.submit(2) (provider) | [`20071694…`](https://stellar.expert/explorer/testnet/tx/2007169416aa24d25be480aa1da25b2f22cefd16ba9de4f276da91e837b5e16f) |
| sdk · 2026-12-17 21:14 | createDeal | [`c69e9892…`](https://stellar.expert/explorer/testnet/tx/c69e98921ad9c619d021607f673eef6d4e7387d13930340fb5bb073ac603c5d4) |
| sdk · 2026-12-17 21:14 | fund | [`40e1551b…`](https://stellar.expert/explorer/testnet/tx/40e1551b22e7f08a6d36c841a681c82112006dec4499bd6fda87b2a6775998cb) |
| sdk · 2026-12-17 21:14 | submit(0) | [`7ac2a0c4…`](https://stellar.expert/explorer/testnet/tx/7ac2a0c45dbbbc9da643e52b3b4b8d996dfebe421bc1d140f14fde2163a23fbf) |
| sdk · 2026-12-17 21:38 | createDeal | [`5a6b551a…`](https://stellar.expert/explorer/testnet/tx/5a6b551a1f75e6a55aac212dc239b6dd950da81c4b879844fc6bc9c444c81890) |
| sdk · 2026-12-17 21:38 | fund | [`f48d9ac7…`](https://stellar.expert/explorer/testnet/tx/f48d9ac7271608c631b121905b7f3e51943164ebc512933932e92ed15ac72918) |
| sdk · 2026-12-17 21:38 | submit(0) | [`72ee64b8…`](https://stellar.expert/explorer/testnet/tx/72ee64b888ab87be92f9e45fec9c6311de2b9f02f42e5b5cce9be8854cd320e1) |
| sdk · 2026-12-18 20:43 | createDeal | [`18b22263…`](https://stellar.expert/explorer/testnet/tx/18b22263a423b618ac89fc7ac4681bc7b8dfdc442e4ae555e7b6d724cebdbeed) |
| sdk · 2026-12-18 20:43 | fund | [`489f22fa…`](https://stellar.expert/explorer/testnet/tx/489f22fac3e2bdd70c97ee7c5b39e1aa38f5f626da94cb6965ca16774ee6989b) |
| sdk · 2026-12-18 20:43 | submit(0) | [`9b44aa48…`](https://stellar.expert/explorer/testnet/tx/9b44aa48160b85aae5b22de552a87d632e2f3a57f6955080b4e1c546214ab420) |
| keeper · 2026-12-18 20:50 | fund 0.10 USDC into the closed deal CC3RG7TX… (allowExcess) | [`7e22ba2e…`](https://stellar.expert/explorer/testnet/tx/7e22ba2eb28cbba9915a2bd9721730b85959ee5bc5504e5d0dfa6f2534d5b3d9) |
| rehearsal · 2026-12-17 21:51 | [A] createDeal | [`26658c6c…`](https://stellar.expert/explorer/testnet/tx/26658c6c484c1402f4c7dadc86c6dcc6e66e5870a68f18882a49a885870c52ad) |
| rehearsal · 2026-12-17 21:51 | [A] fund 0.20 USDC | [`dff17a24…`](https://stellar.expert/explorer/testnet/tx/dff17a24a1bcaa07b533dfb1ea659f5553e44507c5e55af1e181fcb05b0fb46f) |
| rehearsal · 2026-12-17 21:51 | [B] createDeal | [`35482cc7…`](https://stellar.expert/explorer/testnet/tx/35482cc783582bfa34f4875f0a95f8dc5e26ff67d382e9bf521cdec40e043542) |
| rehearsal · 2026-12-17 21:51 | [B] fund 0.10 USDC | [`641ad180…`](https://stellar.expert/explorer/testnet/tx/641ad180663a61168e5001e9ef9c4a9956667fe0c32fc30c124ea6dbc1159591) |
| rehearsal · 2026-12-17 21:51 | [C] createDeal | [`bca003c2…`](https://stellar.expert/explorer/testnet/tx/bca003c2165de9c68179b9a5c12af24516d84a3b42913192a342e54491f9c69f) |
| rehearsal · 2026-12-17 21:51 | [C] fund 0.30 USDC | [`8998b04d…`](https://stellar.expert/explorer/testnet/tx/8998b04d32144a41145c303ec2d048a49e0617ed1796413efad2232504d720dc) |
| rehearsal · 2026-12-17 21:51 | [A] submit(0) | [`d648423b…`](https://stellar.expert/explorer/testnet/tx/d648423b8f6b5cc6c3312c7e5c4cefc0f0c184aa77ca0e3f23c108f0ab4c8f78) |
| rehearsal · 2026-12-17 21:51 | [C] submit(0) | [`64ce8fb6…`](https://stellar.expert/explorer/testnet/tx/64ce8fb63d3a44e779e88b11be553a72994509d4dfee19436c60fb7299e53211) |
| rehearsal · 2026-12-18 20:49 | [A] createDeal | [`ce962871…`](https://stellar.expert/explorer/testnet/tx/ce962871db81c6772d089c8ba04776a08cd99f2a43dc3c8e2ab618555992a6f3) |
| rehearsal · 2026-12-18 20:49 | [A] fund 0.20 USDC | [`bb589e22…`](https://stellar.expert/explorer/testnet/tx/bb589e225898b2c43975b51f8031292224b450d42be54c240e665d1be57b70e0) |
| rehearsal · 2026-12-18 20:49 | [B] createDeal | [`bcac7c6a…`](https://stellar.expert/explorer/testnet/tx/bcac7c6a790994f68cf49a02f12f9030773d415f24ad68f0f8bfe8a550b5875c) |
| rehearsal · 2026-12-18 20:49 | [B] fund 0.10 USDC | [`b4451c35…`](https://stellar.expert/explorer/testnet/tx/b4451c35e169b754c5a418719642a8fdf14cabbbd68a3a137e34b982cda9975a) |
| rehearsal · 2026-12-18 20:49 | [C] createDeal | [`835a948d…`](https://stellar.expert/explorer/testnet/tx/835a948d3738efa593c00963e64feae791868c52f35c0bada7c8f9484eb7a6e9) |
| rehearsal · 2026-12-18 20:49 | [C] fund 0.30 USDC | [`7f98f0ff…`](https://stellar.expert/explorer/testnet/tx/7f98f0ff8ab79e8b6dd5a07c95004cf8a71b11e4c01a2dd85ed722fd0f4d50d6) |
| rehearsal · 2026-12-18 20:49 | [A] submit(0) | [`918c592e…`](https://stellar.expert/explorer/testnet/tx/918c592ee55c1add8f5528c7e88475f107ea4d3a309ba8f77c371dcf9b4d5e54) |
| rehearsal · 2026-12-18 20:49 | [C] submit(0) | [`5cfbf2ac…`](https://stellar.expert/explorer/testnet/tx/5cfbf2ac768cc553381150c36fa1fe7e7feee329eadb16f8e3b2e9772593bb78) |
| rehearsal · 2026-12-19 12:01 | factory.create_deal: Trustless Work escrow + account + referee, 3 milestones | [`f05f1817…`](https://stellar.expert/explorer/testnet/tx/f05f18178c4821681a25f82ffb72cd0c28ff3fb60071976f129c086d83540c39) |
| rehearsal · 2026-12-19 12:01 | trustless-work.fund_escrow 0.32 USDC (client) | [`96fb99ce…`](https://stellar.expert/explorer/testnet/tx/96fb99ceffaec807675996ab889bb8694886d3070ad1798492fd1d3c13498f92) |
| rehearsal · 2026-12-19 12:01 | account.submit(0) (provider) | [`1c85ec99…`](https://stellar.expert/explorer/testnet/tx/1c85ec994e70bcbdd7eb8410f57f577e181770325d5203c3ac4178c41f7acefa) |
| rehearsal · 2026-12-19 12:01 | account.submit(2) (provider) | [`c3ea0cf8…`](https://stellar.expert/explorer/testnet/tx/c3ea0cf8468d3e1622aca579cc39f559df1b86d5a7e6cd9c7c284bc5f99c52c2) |

#### Keeper upkeep: TTL extension (3)

| run | step | transaction |
|---|---|---|
| keeper · 2026-12-17 21:18 | keeper extend (code.trustless-work) | [`2393fb6c…`](https://stellar.expert/explorer/testnet/tx/2393fb6c1aa8d14c922367ba65838660fe62442cd114f0281cf5e1937567d9d0) |
| keeper · 2026-12-17 21:18 | keeper extend (escrow.instance, escrow.data) on CBH4HA6M… | [`11b282c3…`](https://stellar.expert/explorer/testnet/tx/11b282c30d2b647ce60ca405977ffa30e7d9a9dc7e8630b6f15b030e22b8f6aa) |
| keeper · 2026-12-17 21:18 | keeper extend (escrow.instance, escrow.data, escrow.balance) on CALXZ4Q5… | [`fe660dd4…`](https://stellar.expert/explorer/testnet/tx/fe660dd40c2b9b446b07d59db68a932e3e6a3ac022acd994d79d3f8bfdc16a10) |
<!-- /n -->

## Mainnet

One deal between the project's own keys, real USDC, three milestones: silence, deadline and local value (<!-- n:mainnet.local -->80 CLP<!-- /n --> at the Reflector rate), <!-- n:mainnet.usdc -->0.32<!-- /n --> USDC in total.

<!-- n:block.contracts.mainnet -->
| | |
|---|---|
| factory | [`CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ`](https://stellar.expert/explorer/public/contract/CATS4ZCSDYD7ERJYINGL5IC2RMX2NPC2G4TK5VXYR2XZGJSBTMQS57PJ) |
| contracts built from | [release v0.2.0](https://github.com/RaYYeR220/otorga/releases/tag/v0.2.0) (SEP-55 build, [attestations](https://github.com/RaYYeR220/otorga/attestations)) |
| otorga-account wasm | `73cf1f5d90a4a773cc1e1cb8b20f329a1edadc1e082db4d2616263aa56db29be` |
| otorga-referee wasm | `8684b06f8e6937348a37b99a82e449a8c9a92b8ed78994db3888b3b0dc772990` |
| otorga-factory wasm | `5b45d074ba32e9f21cd1abfd13883c7848ef16d76441aefb52ae5a8a31569a77` |
| Trustless Work escrow wasm | `2ddb5ef1f8f029ea93313ed7a6886f763eda7287d8a08bacc0a427ab0aa1dc1f` |
| USDC | [`CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75`](https://stellar.expert/explorer/public/contract/CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75) |
| Reflector FX oracle | [`CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC`](https://stellar.expert/explorer/public/contract/CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC) |
<!-- /n -->

<!-- n:block.deploy.mainnet -->
| deployment step | transaction |
|---|---|
| install otorga_account_v0.2.0.wasm | [`b628b944…`](https://stellar.expert/explorer/public/tx/b628b944e706eea123c813f8ba06dfecb6637f2a3d21cedbcfe9f54214de35c9) |
| install otorga_referee_v0.2.0.wasm | [`1d6a9e3a…`](https://stellar.expert/explorer/public/tx/1d6a9e3a58548670fd4f968ce02803ff39c3e43a5a293ec9dca2f5d59bf2ef27) |
| install otorga_factory_v0.2.0.wasm | [`386120b2…`](https://stellar.expert/explorer/public/tx/386120b237a6e7fc1b623446fdca4cfa6bd4e9ad0403c358cfc0fc203f821760) |
| deploy the factory | [`005462ec…`](https://stellar.expert/explorer/public/tx/005462ec42a92856c1c50c4acd60be1bd21bd0e3ee43af17b8fd5093d277e741) |
<!-- /n -->

<!-- n:block.proof.mainnet -->
#### Review window: released after silence (2)

| run | step | transaction |
|---|---|---|
| live · 2026-12-19 12:08 | keeper -> TW approve_milestone(0), Proof::Rule | [`75037caa…`](https://stellar.expert/explorer/public/tx/75037caadfc3d38f7457f76d9b5fe1391f5ddf347132e42309514c56eefda196) |
| live · 2026-12-19 12:08 | keeper -> TW release_milestone_funds(0), Proof::Rule | [`83e28f79…`](https://stellar.expert/explorer/public/tx/83e28f797f7dc5b09cb33354c5c1dd5029d8227008e631cb0eb6790a12ada25c) |

#### Deadline: refunded when nothing was delivered (2)

| run | step | transaction |
|---|---|---|
| live · 2026-12-19 12:08 | keeper -> TW dispute_milestone(1) after the deadline, Proof::Rule | [`9d3bc1b5…`](https://stellar.expert/explorer/public/tx/9d3bc1b53158a7fd21f0dc95ad0df4c989d4e9172ce7f990a7cc0f7aa59b5b0d) |
| live · 2026-12-19 12:08 | account.expire(1) -> referee refunds the client | [`7a30f820…`](https://stellar.expert/explorer/public/tx/7a30f820e6cf7dbe9167a50a6414ef88df09ea4b480530b052d748dae9e87dd1) |

#### Local value: paid at the Reflector rate (1)

| run | step | transaction |
|---|---|---|
| live · 2026-12-19 12:08 | account.fire(2): 80 CLP at the Reflector rate | [`2c04ee90…`](https://stellar.expert/explorer/public/tx/2c04ee90fa9d3c04bac111b5a69328cd9e779492a4a321a76ee4add7c604ed14) |

#### Refused on-chain (too early) (1)

| run | step | transaction |
|---|---|---|
| live · 2026-12-19 12:08 | keeper -> TW approve_milestone(0) inside the review window (refused) | [`b8e07734…`](https://stellar.expert/explorer/public/tx/b8e07734dcb764fa5db59e50d21ecdfec284115db677ba30d2a8d8ed917b6589) |

#### Deal setup: create, fund, deliver (8)

| run | step | transaction |
|---|---|---|
| live · 2026-12-19 12:08 | create the provider account (2 XLM: reserve, USDC trustline, its own fees) | [`349b01a3…`](https://stellar.expert/explorer/public/tx/349b01a3394123a27108c8b14ae2a3b777c554bdae7b19a4c5e86be5324774c4) |
| live · 2026-12-19 12:08 | USDC trustline (client) | [`61465b68…`](https://stellar.expert/explorer/public/tx/61465b688d4edc0a178d9e6afbe74f276a61ebb57c9301e97fc1c1d066f3bc0c) |
| live · 2026-12-19 12:08 | USDC trustline (provider) | [`ee2c9dfb…`](https://stellar.expert/explorer/public/tx/ee2c9dfb0a2574fe6da6b39fe716277b6467e0744a5cbfc4d1f35443b634e573) |
| live · 2026-12-19 12:08 | swap 2.7775 XLM -> 0.3339 USDC on the Stellar DEX (path payment strict send) | [`7ba55bda…`](https://stellar.expert/explorer/public/tx/7ba55bda5724f74a84096d3db780668e135bf34cf9be1e79d30be68f62bd1b84) |
| live · 2026-12-19 12:08 | factory.create_deal: Trustless Work escrow + account + referee, 3 milestones | [`c68077c9…`](https://stellar.expert/explorer/public/tx/c68077c912100a0e5c70175c1a2db9fdfa07caefee3d2305e5f2195290e4ea96) |
| live · 2026-12-19 12:08 | trustless-work.fund_escrow 0.32 USDC (client) | [`80089ee4…`](https://stellar.expert/explorer/public/tx/80089ee4cb51f981b688ebcfa37d5193fb51326f0c87804767b12f14165d1c94) |
| live · 2026-12-19 12:08 | account.submit(0) (provider) | [`70ca395d…`](https://stellar.expert/explorer/public/tx/70ca395d32c0b53601124f809b2c9433cbc0345d5a5adcd95cca1fdcf009d0eb) |
| live · 2026-12-19 12:08 | account.submit(2) (provider) | [`941610c0…`](https://stellar.expert/explorer/public/tx/941610c0653eb0e4d2d339425d98dd9c6ab6e875278a64960da909ab4dd44889) |
<!-- /n -->

## Upstream

- [Comment on Trustless Work #132](https://github.com/Trustless-Work/trustlesswork-smart-contract-stellar/issues/132#issuecomment-7866549198): the deadline and review-window pattern, and the custom-account pitfall.
- [Trustless Work #143](https://github.com/Trustless-Work/trustlesswork-smart-contract-stellar/issues/143): stalled escrows on mainnet, 21 of 22 with their balance entry archived.
