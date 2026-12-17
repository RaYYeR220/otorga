# Census: Trustless Work escrows waiting for a click

How many Trustless Work (TW) escrows on Stellar mainnet were funded and then never moved? This census counts every TW escrow ever deployed, reads its live state, and checks whether it ever paid anyone. It is read-only. It uses the public [Hubble](https://developers.stellar.org/docs/data/analytics/hubble) dataset on BigQuery, public Horizon and the public Soroban RPC. No keys are needed.

**Snapshot:** live state read at RPC ledger **66049966** (2026-12-17 20:59:21 UTC). Hubble history covers every change up to ledger 66049733 (20:39:56 UTC). The last TW activity anywhere was ledger 65998911 (2026-12-14 22:04 UTC), so no TW change falls between the two.

The data is in [`results/census.json`](../results/census.json): `totals` plus one row per escrow.

## Result

| | escrows | USDC held now |
|---|---:|---:|
| TW escrows ever deployed (12 wasm versions, V1 + V2) | 1,441 | 535.98 |
| funded at some point | 958 | |
| never funded | 483 | 0 |
| moved money (released / resolved / fee paid / balance went down) | 929 | 88.72 (10 still hold the rest of a partly released escrow) |
| **stalled**: funded, never moved, still holding | **29** | **447.26** |
| **stalled, test-like excluded** | **22** | **435.00** |

The 22 non-test stalled escrows:

- **All 22 have waited more than 90 days.** Days since the last on-chain activity: median 161.5, minimum 121, maximum 461.1.
- 13 hold their full escrow amount (397 USDC). 9 hold part of it (38 USDC).
- **Work delivered and never paid: 4.** One is delivered but not approved (`CBPMO5HF…`, status `delivered` with evidence). Three were approved and never released (`CBEZGDJ4…`, `CBJCGDOV…`, `CAOKHMG7…`).
- 18 have not been touched since they were initialised.
- 0 have an open dispute. Nobody disagreed; nobody acted.
- **21 have their token balance entry archived** (Soroban state expiry). Nobody can release them until someone restores the entry. The Otorga keeper restores and extends exactly these entries for the deals it watches.

### All 29 stalled escrows (test-like included)

| contract | ver | created | last activity | days | held / amount (USDC) | state | balance archived | test-like |
|---|---|---|---|---:|---|---|---|---|
| `CCK5G332FFUWYRN4GNWDJPAOMDFH3CCKTKIRLVYJ4N3AIP6TQWAU7WHE` | v1-single | 2025-09-12 | 2025-09-12 | 461.1 | 1 / 5 | untouched since init | yes | no |
| `CCEW2DGIBZMADPR5ADN67DKWH37NN2PHHTQ76XLVQ4L4FWSBFQY5DHLS` | v1-single | 2025-09-30 | 2025-09-30 | 443.5 | 1 / 2 | untouched since init | yes | no |
| `CBFHXEPGLMZ7FZWZFJIO3CTAQ5RIBVDK2VLCRVZFYZUCQ6CDRDRT63NR` | v1-single | 2025-10-01 | 2025-10-01 | 442.5 | 2 / 2 | untouched since init | yes | no |
| `CCPWO54N4OP3ZXPB4VKZ27Z3I3NNMC4M6KHKTAE7QC47BEFLV7Y5B32G` | v1-multi | 2026-02-13 | 2026-02-13 | 307 | 3 / 2 | approved, unreleased | yes | yes (engagement_id/description) |
| `CBU2MYPQGDWAIZOIVWLWTD6QWENEFKN4URI45QGREEM7O4O4ANTUDP7K` | v1-multi | 2026-02-21 | 2026-02-21 | 299.3 | 5 / 1 | untouched since init | yes | no |
| `CBFC6JD6YQCMBSZZSF5LMW2XHGXN7OY2DCPH7TVEMTGOHQW2V5FJ6YNX` | v1-multi | 2026-05-18 | 2026-05-18 | 212.9 | 0.03 / 0.03 | status changed | yes | yes (amount < 1) |
| `CCP37NCKAL5H5XWXMFS3IUGB2SHAPBR5BIVT3XA4WMYIORHMYXUBF2GJ` | v1-single | 2026-05-16 | 2026-05-18 | 212.9 | 0.01 / 0.01 | approved, unreleased | yes | yes (amount < 1) |
| `CBY27QMSOD73RZRBZPFGTNKBX2KMHVGVCLLC2OMEM67YV65ZNV33NR4H` | v1-single | 2026-06-03 | 2026-06-03 | 197.2 | 1 / 1 | approved, unreleased | yes | yes (title) |
| `CAKO47THP6YOWZPFJGYGTXOAJA5UVIMEZJPF6PGUMVWOPY4FGHT3VKBT` | v1-single | 2026-06-25 | 2026-06-30 | 170.6 | 80 / 80 | untouched since init | yes | no |
| `CBOUNW3OUURSH3D55A4SXOCK5KRNZS5BFQSOSGE2K56WFMSVUOVTDG4I` | v1-single | 2026-06-25 | 2026-06-30 | 170.6 | 50 / 50 | untouched since init | yes | no |
| `CDFLQ43WVMWLAERHSLCBBGGQ3CBCRWM4BAWVC6SSVHGO3S7I5A4IDAHG` | v1-single | 2026-06-25 | 2026-06-30 | 170.6 | 50 / 50 | untouched since init | yes | no |
| `CDESPV4F24565U6MRPQWUDYRLBQDKQKBONVB74CSIBJDXCNHDQLZEAUL` | v1-single | 2026-07-02 | 2026-07-02 | 168.6 | 15 / 15 | untouched since init | yes | no |
| `CC4AZ7H3CY3GYYZKXIA2VDT7SPQAYBDVDBY7ODOSPTZYYPNNLNBSKXOG` | v1-single | 2026-07-01 | 2026-07-02 | 168.5 | 15 / 15 | untouched since init | yes | no |
| `CDCFI4M537BC7QAR5E4JLHF7FATII3QSES5EEUFRNOMCKHMIFLHYEUCU` | v1-single | 2026-07-01 | 2026-07-02 | 168.5 | 15 / 15 | untouched since init | yes | no |
| `CBPMO5HFD2W6JWVRVYRU4YZQO4XWSEIQ4M736R3NOXOAOK4WU7S6NKVZ` | v1-single | 2026-07-02 | 2026-07-04 | 166.4 | 15 / 15 | delivered, unapproved | yes | no |
| `CBEZGDJ4Y5HIEUL6QY6KFJGP75VYJK45P3UG7FJWAN5PKVKY4D43FR7M` | v1-single | 2026-07-11 | 2026-07-14 | 156.6 | 25 / 25 | approved, unreleased | yes | no |
| `CCMJAKELTF2FTWF2P4SZVBNCKB6HBDNJJGB3J4ODBS4YROOIBFMDA2PL` | v1-multi | 2026-07-16 | 2026-07-17 | 153.2 | 0.2 / 1.06 | approved, unreleased | yes | yes (title, held < 1) |
| `CBJCGDOVK7BJ7WXZFIPXY5EZLUWLFN63HBSODHY5YZJETHMI3CGJBOG4` | v1-single | 2026-07-16 | 2026-07-21 | 149.7 | 50 / 50 | approved, unreleased | yes | no |
| `CA3GTTCBFLG6Q4HYV4TX67LSUPI4YSJ6CJIDQ4DYXJH34ROYD7K2AZNH` | v1-multi | 2026-07-27 | 2026-07-28 | 142.8 | 1 / 1000 | untouched since init | yes | no |
| `CAOKHMG7CWGGSSN43RP4AVLG5QM3NGFQZCW5KDQGIPZGMANRXHLTF5FP` | v1-single | 2026-07-23 | 2026-07-28 | 142.8 | 25 / 25 | approved, unreleased | yes | no |
| `CDH72V4REAOS73ZNE2YM4P25V3HPBURFFFGDPMRFA5D27HSUN25WTXB5` | v1-single | 2026-07-23 | 2026-07-28 | 142.8 | 50 / 50 | untouched since init | yes | no |
| `CDXIWIGDSFRQ6PFO7HI5EXZXPDKTRK4YEEFVV6IGHO3Z3Q3FMBFOGV7Y` | v1-multi | 2026-07-27 | 2026-07-28 | 142.1 | 2 / 1000 | untouched since init | yes | no |
| `CATKWQXYYZ4J2FRBKTU7ET2DLPZOY6C6NT5XFJZRURGBN33MZPYMEL2A` | v1-multi | 2026-07-27 | 2026-07-28 | 142 | 2 / 500 | untouched since init | yes | no |
| `CAYNB6H423ZOXBW4WXSP3HW26GDRKYCXVZIE5RO6IAPYSPEO5ZD3B4A4` | v1-multi | 2026-07-27 | 2026-07-28 | 142 | 3 / 1000 | untouched since init | yes | no |
| `CAD35AGJDF4CQFDC5QYDEDY7MOWVSPJONFO4UGV7NS7ZYIKWMFJKRK2C` | v1-multi | 2026-07-27 | 2026-07-29 | 141.8 | 15 / 1000 | untouched since init | yes | no |
| `CDRV3NLD2E7HYK5X7YJTWXLGD66XIBM2GQUX2VM4L7PZIWEHPKGCLZLU` | v1-multi | 2026-07-27 | 2026-07-29 | 141.8 | 12 / 500 | untouched since init | yes | no |
| `CAC4IETJ35MM2C5AIYZRAIXZ5M3RJANKHVI4JLYMLXXTBJDFLGXJGAS3` | v1-multi | 2026-08-18 | 2026-08-18 | 121 | 1 / 1000 | untouched since init | no | no |
| `CBJLLLHM4CYMAEGYPJLPN4GRUHEE2WOHKJ26XMJGHC2FBRAQU4NUUNL2` | v2-single | 2026-09-03 | 2026-09-04 | 104.1 | 0.02 / 1 | untouched since init | no | yes (held < 1) |
| `CDGNNSPRABHTOF3SE4ZFIABOI5UGO55AP6G4UZSM7MSW6SDW2TFF44KJ` | v1-multi | 2026-11-23 | 2026-11-23 | 23.9 | 8 / 9 | approved, unreleased | no | yes (title) |

## Definitions

- **escrow**: a contract whose storage ever held a TW-shaped `Escrow` value, in either storage layout. That value is a map with `engagement_id`, `roles`, `milestones` and `trustline`. Its wasm must also contain the TW fee account string; all 12 wasm hashes were checked.
- **moved**: any of the following:
  - a milestone (or a single-release escrow) has `released` or `resolved` set;
  - the contract ever paid the TW fee account `GBWWSOAT…KSZN` (Horizon);
  - its token balance ever went down (Hubble history).
- **stalled**: not moved, and the live balance of its own trustline token is above 0.
- **test-like**: the title, engagement_id or description matches `/test|prueba|demo/i`, or the escrow amount is below 1, or the held balance is below 1.
- **days since last activity**: snapshot time minus the close time of the later of the last change to the escrow's state entry and the last change to its token balance.
- **delivered but unapproved**: an unreleased, unapproved milestone whose status is delivered, completed or submitted, or whose evidence is non-empty.

## Method

Every BigQuery call starts with a free `--dry_run` and runs with `--maximum_bytes_billed=322122547200` (300 GiB). The SQL goes through stdin, because the `bq` CLI treats a query starting with `--` as a flag.

1. **Every escrow and its full history:** [`q2_escrows_history.sql`](q2_escrows_history.sql) on `crypto-stellar.crypto_stellar.contract_data_v2`, which keeps every version of every contract entry. It runs over two windows that together cover everything since 2024-01-01, before Soroban launched on mainnet:
   ```sh
   bq query --project_id=<your-project> --use_legacy_sql=false --format=json -n 10000000 \
     --parameter="window_start:TIMESTAMP:2025-09-01 00:00:00" --parameter="window_end:TIMESTAMP:2100-01-01 00:00:00" \
     < q2_escrows_history.sql > data/q2a_raw.json      # 1,404 escrows
   bq query ... --parameter="window_start:TIMESTAMP:2024-01-01 00:00:00" --parameter="window_end:TIMESTAMP:2025-09-01 00:00:00" \
     < q2_escrows_history.sql > data/q2b_raw.json      # 37 escrows (Jul–Aug 2025)
   ```
   For each escrow it returns the latest `Escrow` value, the instance's wasm and creation ledger, and every version of its token `Balance(<escrow>)` entries.
2. **TW provenance:** `node verify_wasm.mjs <hashes…>` reads each wasm from RPC. All 12 contain the TW fee account and TW function names.
3. **Who paid a fee:** `node fee_payers.mjs` pages Horizon for every operation on the TW fee account (2,576 operations, 2,586 credits, 911 paying contracts).
4. **Live state and the census:** `node build_census.mjs` reads, through `getLedgerEntries`, every escrow's instance, its `Escrow` entry and its balance in every token seen. It writes `results/census.json`. The RPC also returns archived entries, which is how archived balances are detected.

[`q1_escrows_current.sql`](q1_escrows_current.sql) queries `crypto_stellar_dbt.contract_data_current` and only sees the newer, persistent-layout escrows. It is a cross-check: 1,315 escrows, exactly the persistent-layout count in Q2.

Rebuild from saved exports, with no BigQuery cost: `npm install && node build_census.mjs`. The raw exports in `data/` (27 MB) are not in the repository; run steps 1–3 to produce them. The live RPC values move forward to the current ledger.

## Cross-checks (all pass)

- All 911 contracts that ever paid the TW fee account are in the census, so no escrow that moved money is missing.
- The latest `Escrow` struct in Hubble equals the live RPC struct for all 1,441 escrows (0 mismatches, after decoding Hubble's `\xNN` / `\n` string escapes).
- Every moved escrow has a `released` or `resolved` flag and a balance decrease. 18 moved without paying the fee account. They all run one of the six wasm versions deployed before November 2025.
- 0 escrows are "funded, now empty, but no release signal".

## Bytes processed

| query | bytes billed |
|---|---:|
| Q2, window 2025-09-01 → now | 248,363,614,208 |
| Q2, window 2024-01-01 → 2025-09-01 | 37,259,051,008 |
| Q1 current state (cross-check) | 136,399,814,656 |
| one-escrow history probe (storage layout discovery) | 19,814,940,672 |
| small probes, `contract_code` lookups, freshness check | ~363,000,000 |
| **total** | **442,190,790,656 (411.8 GiB)** |

At the on-demand rate of $6.25/TiB this is about **US$2.51**. To reproduce only the census, run the two Q2 queries: 285.6 GB, about US$1.62.

## Limitations

- **Stalled does not always mean abandoned.** 7 of the 22 are Kindfi donation pots, each holding 1 to 15 USDC against a 500 to 1,000 USDC target. They may be open fundraisers rather than stuck work. 9 of the 22 hold less than their escrow amount.
- **Same approver and service provider.** In 10 of the 22, one address holds both roles. It could have released its own escrow at any time. These escrows are flagged (`self_dealing`) but not excluded.
- **Test-like is a regular expression.** It has false positives: the title "Best Non-Testing Usage" matches. `DECAF` matches only because its description pastes a wallet message that mentions "Test SDF Network". It also misses tests that use other words.
- **Days since last activity counts on-chain state changes only**, to the escrow entry or its balance. Reads, TTL bumps and anything off-chain are invisible.
- **Only the escrow's own trustline token counts toward stalled.** Other tokens sent to an escrow, such as stray XLM, are listed per row in `balance_other_tokens`.
- **37 escrows created before 2025-09-01** have Hubble balance history only up to 2025-08-31. Their current state comes from RPC: 32 never funded, 5 moved, none stalled.
- **Hubble keeps one row per entry per ledger.** A fund and a release in the same ledger would net out in the balance history. The flag and fee signals cover that case.
- **Escrows created after Hubble's cutoff are not covered.** That gap is ledgers 66049733 → 66049966, about four minutes, and TW had no on-chain activity after 2026-12-14.
